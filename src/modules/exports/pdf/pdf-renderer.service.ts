import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Browser } from 'puppeteer-core';

export interface RenderPdfOptions {
  html: string;
  paperSize?: 'A4' | 'A5';
  landscape?: boolean;
  headerTitle?: string;
  footerLeft?: string;
}

const PDF_RENDER_TIMEOUT_MS = 30_000;

const DEFAULT_CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

const ESM_WORKER_SCRIPT = `
import puppeteer from 'puppeteer-core';
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const browser = await puppeteer.launch({
  executablePath: payload.executablePath,
  headless: true,
  pipe: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
try {
  const page = await browser.newPage();
  await page.setJavaScriptEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', (r) => (r.url().startsWith('data:') || r.url() === 'about:blank' ? r.continue() : r.abort()));
  await page.setContent(payload.html, { waitUntil: 'load', timeout: 30000 });
  const pdf = await page.pdf(payload.pdfOptions);
  process.stdout.write(Buffer.from(pdf));
} finally {
  await browser.close();
}
`;

@Injectable()
export class PdfRendererService implements OnModuleDestroy {
  private readonly logger = new Logger(PdfRendererService.name);
  private browserPromise: Promise<Browser> | null = null;

  constructor(@Optional() private readonly configService?: ConfigService) {}

  resolveChromeExecutablePath(): string | null {
    const configured =
      this.configService?.get<string | null>('app.pdfChromeExecutablePath') ??
      process.env.PDF_CHROME_EXECUTABLE_PATH?.trim() ??
      null;
    if (configured && existsSync(configured)) {
      return configured;
    }
    for (const candidate of DEFAULT_CHROME_CANDIDATES) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  private async importPuppeteer(): Promise<typeof import('puppeteer-core')> {
    // TypeScript compiles literal import() to require() under module:"commonjs",
    // whereas puppeteer-core v26 is pure ESM; preserve native import() for Nest runtime.
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const dynamicImport = new Function('specifier', 'return import(specifier)') as (
      specifier: string,
    ) => Promise<typeof import('puppeteer-core')>;
    return dynamicImport('puppeteer-core');
  }

  private async getBrowser(executablePath: string): Promise<Browser> {
    if (!this.browserPromise) {
      const puppeteerMod = await this.importPuppeteer();
      const puppeteer = puppeteerMod.default;
      this.browserPromise = puppeteer.launch({
        executablePath,
        headless: true,
        pipe: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
        ],
      });
    }
    try {
      const browser = await this.browserPromise;
      if (!browser.connected) {
        this.browserPromise = null;
        return this.getBrowser(executablePath);
      }
      return browser;
    } catch (err) {
      this.browserPromise = null;
      throw err;
    }
  }

  async renderHtmlToPdfBuffer(options: RenderPdfOptions): Promise<Buffer> {
    const executablePath = this.resolveChromeExecutablePath();
    if (!executablePath) {
      throw new Error(
        'No Chrome/Chromium executable found for PDF rendering. Configure PDF_CHROME_EXECUTABLE_PATH.',
      );
    }

    const footerLeftSafe = (options.footerLeft ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const pdfOptions = {
      format: options.paperSize ?? 'A4',
      landscape: options.landscape ?? false,
      printBackground: true,
      preferCSSPageSize: false,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `
        <div style="width:100%;font-size:8px;color:#4b5563;padding:0 12mm;display:flex;justify-content:space-between;font-family:system-ui,sans-serif;">
          <span>${footerLeftSafe}</span>
          <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
        </div>
      `,
      margin: {
        top: options.paperSize === 'A5' ? '10mm' : '12mm',
        right: options.paperSize === 'A5' ? '10mm' : '12mm',
        bottom: options.paperSize === 'A5' ? '14mm' : '16mm',
        left: options.paperSize === 'A5' ? '10mm' : '12mm',
      },
    } as const;

    try {
      const browser = await this.getBrowser(executablePath);
      const page = await browser.newPage();
      try {
        // Documents are fully server-rendered, escaped HTML with inline styles and data: URI
        // images. Disable scripts and block every non-inline request so a malformed value can
        // never execute script, reach the network, or read local files (file://).
        await page.setJavaScriptEnabled(false);
        await page.setRequestInterception(true);
        page.on('request', (request) => {
          const url = request.url();
          if (url.startsWith('data:') || url === 'about:blank') {
            void request.continue();
          } else {
            void request.abort();
          }
        });
        page.setDefaultTimeout(PDF_RENDER_TIMEOUT_MS);
        await page.setContent(options.html, { waitUntil: 'load', timeout: PDF_RENDER_TIMEOUT_MS });
        const pdfBytes = await page.pdf({ ...pdfOptions, timeout: PDF_RENDER_TIMEOUT_MS });
        return Buffer.from(pdfBytes);
      } finally {
        await page.close();
      }
    } catch (err) {
      // Jest CommonJS VM contexts do not support native ESM dynamic import();
      // delegate seamlessly to a clean Node ESM subprocess when running inside Jest.
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING') ||
        msg.includes('experimental-vm-modules')
      ) {
        return this.renderViaEsmSubprocess({
          executablePath,
          html: options.html,
          pdfOptions,
        });
      }
      throw err;
    }
  }

  private renderViaEsmSubprocess(payload: {
    executablePath: string;
    html: string;
    pdfOptions: Record<string, unknown>;
  }): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', ESM_WORKER_SCRIPT], {
        cwd: process.cwd(),
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];

      child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) {
          resolve(Buffer.concat(stdoutChunks));
        } else {
          reject(
            new Error(
              `PDF ESM worker failed (exit ${code}): ${Buffer.concat(stderrChunks).toString('utf8')}`,
            ),
          );
        }
      });
      child.stdin.write(JSON.stringify(payload));
      child.stdin.end();
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.browserPromise) {
      try {
        const browser = await this.browserPromise;
        await browser.close();
      } catch (err) {
        this.logger.warn(`Failed closing PDF browser cleanly: ${String(err)}`);
      } finally {
        this.browserPromise = null;
      }
    }
  }
}
