# Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be created by the authenticated owner (`request.auth.uid == userId`), must always carry `role == 'student'`, and cannot contain PII such as `email` or `phone`.
2. A `TeacherGrant` document at `/teachers/{userId}` can only be created or deleted by the bootstrapped administrator (configured admin email with `email_verified == true`).
3. A `GradeConfig` document at `/gradeConfigs/{gradeId}` can only be written by a verified teacher (`isTeacher()`), with `gradeNumber` bounded between `5` and `11`, `allowedReagentIds.size() <= 40`, and `allowedChainIds.size() <= 20`.
4. An `ExperimentRecord` at `/experiments/{experimentId}` can only be created by a verified student with `studentId == request.auth.uid`, initial `status == 'submitted'`, `teacherGrade == 0`, `teacherComment == ''`, `gradedBy == ''`, and server timestamps (`request.time`).
5. Once an `ExperimentRecord` reaches terminal `status == 'graded'`, students cannot modify it. Only `isTeacher()` can transition `status` from `'submitted'` to `'graded'` with a valid integer `teacherGrade` in `[2, 5]`.
6. A `ChainProgress` document at `/chainProgress/{progressId}` is owned strictly by `studentId == request.auth.uid`, with `completedSteps >= 0 && completedSteps <= totalSteps` and immutable `createdAt`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)
1. **Self-Assigned Role Escalation**: Student attempts `setDoc('/users/studentA', { role: 'teacher', ... })`.
2. **Ghost Field Injection (Shadow Write)**: Student creates `/experiments/exp1` with extra `{ isVerified: true }`.
3. **Spoofed Student ID**: Student A creates `/experiments/exp2` with `studentId: 'studentB'`.
4. **Pre-Graded Experiment Creation**: Student creates `/experiments/exp3` with `status: 'graded', teacherGrade: 5`.
5. **Student Self-Grading Update**: Student updates their own `/experiments/exp1` setting `teacherGrade: 5, status: 'graded'`.
6. **Terminal State Tampering**: Student updates `observationNote` after `status == 'graded'`.
7. **Grade Out-of-Bounds**: Teacher attempts to grade `/experiments/exp1` with `teacherGrade: 99`.
8. **Grade Config Tampering by Student**: Student attempts to update `/gradeConfigs/grade-5` to unlock hazardous reagents.
9. **Spoofed Unverified Email Admin**: Unverified token matching admin email attempts write to `/teachers/attacker`.
10. **Client-Forged Timestamp**: Client sends `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()`.
11. **Oversized ID Poisoning**: Client writes to `/experiments/` with a 300-character document ID.
12. **Cross-Student Scraping (`list`)**: Student A runs unconstrained `getDocs(collection(db, 'experiments'))` without `where('studentId', '==', uid)`.
