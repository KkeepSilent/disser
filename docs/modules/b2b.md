# B2B / educational classes

## Purpose
Provide institutions with private trading-practice environments and teacher feedback.

## Navigation and isolation
- "Учебный класс" is a separate tab within Education, not part of the main portfolio.
- Each class has its own practice trades, portfolio and virtual balances. Personal funds and results are unaffected.
- Student-facing UI does not show the class roster, classmates' profiles, trades, notes or results.

## Roles and permissions
| Action | Teacher assigned to class | Student member |
|---|---|---|
| View own class student list | Yes | No |
| Review class trades | Assigned students only | Own only |
| Create private feedback on a trade | Yes, for own class students | No |
| Read feedback | Notes they authored/are authorized to review | Only notes addressed to them |
| Publish class-only lessons | Yes | No |
| Read published private lessons | Own class | Own assigned class |

Unrelated users and teachers have no access. Institution/admin privileges require a separately defined policy; do not infer them.

## Teacher workflow
Select an assigned student and review their class trades. Identify mistakes and write a short private note linked to the student and, where appropriate, the trade. Publish lessons visible only to the class. Provide a clear distinction between personal and classroom activity.

## Student workflow
Open the class area in Education, access assigned lessons, practice on separate virtual funds, and read notes addressed to them. Never expose another student's data.

## Open decisions
Reset rules, note deletion and notifications, content review and billing details remain open.

## Implemented classroom rules
- Each membership starts with 25,000 virtual USD. Education and Account display class balances, trade counts, realized results and progress separately for each class. Graded quizzes count even when the score is zero.
- Opening a long or short reserves the full trade value rounded up to cents. Closing releases the reserve plus realized P&L, with losses capped at the reserve. Class practice uses the shared price feed and charges no fees.
- The class practice API derives the student from the session. Membership and ownership are checked in the database. Orders lock the class wallet and opening requests use an idempotency key.
- Teachers can save and edit one note per classroom position. Existing feedback on personal trades remains in the recipient's archive. No personal trades are copied into classes.
- Students can reopen lessons, with one graded attempt per published lesson version. A content revision allows a new attempt.

## Acceptance checks
1. An authorized teacher can review an assigned student's class trade and add a note.
2. Only the intended student receives/views the note; other students and unrelated teachers are denied via UI/API/database.
3. Students cannot list the class roster or retrieve peer data via guessed IDs.
4. A class lesson is invisible outside its permitted membership.
5. A class trade cannot alter personal holdings or another class's balances.

## Regression and membership lifecycle
Run `supabase/tests/class-peer-isolation.sql` on a disposable migrated database. It exercises two classmates, hidden drafts, independent grades and wallets, private notes, direct database grants and post-removal access. Staff access is separate from application class membership; a staff role by itself grants no class access.

Removal revokes current access; it does not currently erase the historical class wallet/positions or all progress. Existing invitation codes can allow a removed member to rejoin. Before changing this behavior, decide whether removal means temporary access revocation or a permanent ban, and how historical grades, notes and balances should be retained. Do not delete education records or rotate all invites as an accidental side effect.
