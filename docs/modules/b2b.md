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
Class creation/invites, teacher assignment, starting class balance, reset rules, note editing/deletion/notification behavior, content review and billing details require confirmation or existing implementation evidence.

## Acceptance checks
1. An authorized teacher can review an assigned student's class trade and add a note.
2. Only the intended student receives/views the note; other students and unrelated teachers are denied via UI/API/database.
3. Students cannot list the class roster or retrieve peer data via guessed IDs.
4. A class lesson is invisible outside its permitted membership.
5. A class trade cannot alter personal holdings or another class's balances.
