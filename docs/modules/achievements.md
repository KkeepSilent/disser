# Profile, statistics and engagement

## Requirements
- Profile: name, role, current balance, trades, lessons and tests counts.
- Statistics: open/closed trades, winning/losing trades, lessons read and unique passed tests; use clearly defined scopes and definitions. For the personal course, count a lesson once if it has any perfect-score attempt, across all versions; retain individual attempts for analysis. Reading a lesson is not completing its practice stage. Previously awarded achievements and rewards stay intact; new test achievements use the unique lesson count.
- Activity streak: consecutive days with eligible actions.
- Achievements: description and obtained/locked status.
- Daily rewards: calendar displaying claimed and available rewards.

## Initial achievements
- First login; first lesson completed; first test completed.
- First successful trade (opened and closed without error; do not confuse with profitable trade).
- 10 trades; 50 trades.
- 7-day streak; 30-day streak.

## Rules
Compute or grant achievements from server-verified events, not client claims. Prevent duplicate grants/rewards, including retries. Define eligible activity, calendar timezone, reward amounts and reset/claim policy before inventing values. Keep personal statistics separate from classroom activity unless a dedicated scoped view is requested.

## Acceptance checks
Metrics match authoritative data. Repeated events do not duplicate achievements or rewards. Streak and calendar handle day boundaries consistently. Users cannot claim another user's reward.
