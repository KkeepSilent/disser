# Education

## Purpose
Teach exchange trading through lessons, tests and guided virtual practice.

## Requirements
- Organize existing lessons/courses, tests and learning progress.
- Keep required test-based trading access enforcement server-side, based on the current rule set.
- Record attempts and completions consistently; avoid counting retries as new completed lessons unless required.
- Add a separate "Учебный класс" (classroom) area within the Education section for B2B members.
- Class-specific lessons are separate from public content and only available to authorized members of the relevant class.
- Students see their assigned learning content and their own progress; they must not see the class roster or peers' activity.
- AI tutor may support explanations without bypassing assessment requirements.

## Acceptance checks
1. Lesson/test progress persists after reload; the existing trading unlock rule is respected.
2. Public learners cannot read private class lessons, including via direct URLs/API.
3. Class members see only authorized content and their own progress.
4. Class practice remains independent of the personal portfolio.

## Lesson video

The staff lesson editor and the teacher's private class lesson editor each support one optional video. Paste an embeddable YouTube watch/Shorts/share URL, or save the lesson as a draft, reopen it and upload an MP4 (H.264 recommended) or WebM file up to 50 MiB. Choose the frame ratio for YouTube; file uploads detect 16:9 or 9:16 from the decoded video in the browser. The player scales to the available space without cropping or autoplay. An uploaded file plays at its original encoding; it is not transcoded to adaptive bitrate. YouTube manages its own playback quality.

Both editors accept an optional plain-text transcript (up to 20,000 characters), readable independently of playback. For uploaded files, manually paste plain WebVTT subtitles (up to 32,000 characters, 500 cues; RU/EN/KK), with a WEBVTT header followed by blank-line-separated time ranges and text. Captions play through native media controls, without uploading a subtitle file or exposing a separate URL. YouTube captions must be provided on YouTube. Both fields are saved in the existing protected lesson video metadata, and are cleared when the source changes. No speech recognition, caption translation, or additional paid service is introduced.

Apply the `lesson_video` migration before deploying the application. Uploaded files go directly to the private Supabase bucket `lesson-videos`, not through Next.js. The server verifies the editor and lesson (including the teacher's class), then signs a single object path. File playback needs an unlocked published course lesson, or an active membership in the class of a published lesson. Read links expire after 30 minutes and should not be shared. Membership removal blocks new links immediately, but does not individually revoke a previously issued link before it expires. YouTube itself controls external visibility: do not use YouTube for confidential content. The open demo does not include lesson videos.

For staging: check landscape and portrait on mobile and desktop, rejected ratio/files, class isolation and unpublished/locked lessons, replacing/removing media, and seeking on a real upload. Removing or replacing a source detaches it; obsolete/orphaned uploads should be cleaned using Storage API only after checking no lesson references them and signed upload tickets have expired. Monitor bucket quotas before a pilot.

## Dissertation research export

The existing six-question initial and final assessments are separate from practice quizzes and simulated profit. The final assessment unlocks after all published lessons, tests and planned trade exercises. Adaptive remediation already recommends review tasks after failed lesson quizzes. Failed tests do not become recommendations to trade; the next action remains review and retry. The course page shows a personalized next step based on current-version lesson progress: initial assessment, lesson/review/practice, final assessment or completion. The course/trading access rules are unchanged.

The administrator's research CSV (`POST /api/staff/research-results`) accepts an explicit list of up to 500 account UUIDs and a confirmation of the approved cohort; there is no all-user default. It reports one row per selected participant with at least one valid completed assessment. Users without completed assessments are not present in the file; retain the approved cohort count independently. A random export-specific participant ID pairs initial and final scores. The status column distinguishes `paired`, `pre_only` and `post_only` observations. `score_change_pp` is the difference of the two percentages, only for paired observations. Missing results are blank, rather than zero. No username, account UUID, exact date, answers, transaction details or lesson-quiz scores are included; sorted random IDs avoid revealing account/completion order. The separate identified CSV remains for administrative use. Neither endpoint is accessible to teachers, students or non-admin staff.

This is pseudonymization, not a guarantee of anonymity. Export only the authorized study cohort using an approved research protocol and report aggregate results. The administrator must verify consent and exclude QA/demo accounts before selecting UUIDs, using the existing administrative export if necessary. The explicit list limits the query, but the platform does not independently record or verify study consent. Participant IDs change between downloads; do not merge exports using these IDs. For consistent data, use a single export, avoid concurrent deletion, and do not infer improved learning from a scripted QA result. Initial/final tests are not counterbalanced or independently validated: five numerical cases vary, one concept is repeated. Freeze the assessment forms for each actual study cohort; do not change questions mid-study. Report paired sample size and incomplete observations separately and do not infer causation without a suitable comparison design.
