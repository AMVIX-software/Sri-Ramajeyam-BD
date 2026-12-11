# Member, Enrollment, Group & Term Statements API

| Endpoint | Access | Description |
| :--- | :--- | :--- |
| `GET /statements/me` | Member / Admin | Consolidated statement for authenticated member (independent enrollment summaries + opening/closing category balances) |
| `GET /statements/me/enrollments/:enrollmentId` | Member / Admin | Individual Regular or Fund Chit enrollment statement (chronological + obligation-wise, tagging non-cash offsets & reversals) |
| `GET /statements/members/:memberId` | Admin only | Consolidated statement for target member |
| `GET /statements/enrollments/:enrollmentId` | Admin or owning Member | Individual enrollment statement with ownership check |
| `GET /statements/groups/:groupId` | Admin only | Group statement with opening/closing balances & period transactions |
| `GET /statements/terms/:termId` | Admin only | Isolated Fund Chit term statement |
| `GET /statements/funding-sources/:fundingSourceId` | Admin only | Chronological external lender statement separating principal & interest liabilities |
