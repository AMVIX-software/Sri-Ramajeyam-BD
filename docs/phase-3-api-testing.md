# Phase 3 API Testing Guide (Updated Model)

Swagger UI is available in development at `http://localhost:5001/docs`.

## 1. Preview Fixed Chit Payout Schedule
`POST /api/v1/groups/preview-schedule`
```json
{
  "initialPayoutPaise": 5000000,
  "baseContributionPaise": 210000,
  "monthlyInterestPaise": 30000,
  "durationMonths": 25,
  "startMonth": "2026-12",
  "dueDay": 5
}
```

## 2. Create Member with Optional Login
`POST /api/v1/members`
```json
{
  "name": "Kumar",
  "phoneNumber": "9876543210",
  "enableLogin": true
}
```

## 3. Create 25-Month Chit Group (Unlimited Enrollments)
`POST /api/v1/groups`
```json
{
  "name": "Sri Ramajeyam Chit Group A",
  "type": "FIXED_CHIT",
  "initialPayoutPaise": 5000000,
  "baseContributionPaise": 210000,
  "monthlyInterestPaise": 30000,
  "durationMonths": 25,
  "startMonth": "2026-12",
  "dueDay": 5
}
```

## 4. Activate Group & Preview Late Joining (Month 5, 3 Chits = ₹31,500)
1. `POST /api/v1/groups/<groupId>/activate`
2. `POST /api/v1/enrollments/preview-late-joining`
```json
{
  "groupId": "<groupId>",
  "joiningMonthNumber": 5,
  "chitCount": 3
}
```

## 5. Enroll Same Member Multiple Times (Including Active Late Enrollment)
Call `POST /api/v1/enrollments` repeatedly (even past 25 total enrollments):
```json
{
  "memberId": "<memberId>",
  "groupId": "<groupId>",
  "joiningMonthNumber": 5
}
```
Each call generates an independent `ENR-XXXX` and `enrollmentNumber` (`1, 2, ... 26, 27...`) with embedded `lateEnrollmentPreview`.
