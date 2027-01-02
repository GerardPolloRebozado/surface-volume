# Services — the user need each one answers

One line per built-in service: the real need it answers, and the manual task
a workflow removes. Service, trigger and action ids are generated from code
and described by `GET /apps` / `GET /about.json`; this table is the human
reading of that catalogue. Counts in
[FEATURE-STATUS §4](FEATURE-STATUS.md#4-github-issues-vs-reality).

| Service | User need | Task a workflow removes |
|---|---|---|
| AI | Turn unstructured text into a decision (category, extracted fields) without writing rules by hand | Reading and sorting every incoming report/message yourself |
| Calendar | Know about meetings before they start, and keep events in sync | Watching your calendar and copying events between tools |
| Discord | Hear about community activity (new messages, members, threads) without polling the app | Manually checking servers and relaying announcements |
| Google Drive | Know when files change in a folder, and put files away automatically | Checking folders for updates and filing downloads by hand |
| Gmail | React to important mail (and file/label the rest) without living in the inbox | Triaging starred/filtered mail and labelling by hand |
| HTTP | Connect any other tool that speaks HTTP, including your own endpoints | Copy-pasting data between web tools and internal systems |
| Mastodon | Follow an instance and post without opening the client all day | Checking the feed manually and posting from the app each time |
| Notion | Keep a database up to date when items are created or changed, and write pages back from automation | Copying data into Notion pages and watching databases for changes |
| Slack | React to channel messages and reactions, and post updates where the team already is | Monitoring channels and relaying notifications manually |
| Spotify | Hear about new releases from followed artists/episodes, accumulate tracks into playlists | Checking for new releases and building playlists track by track |
| Timer | Start routines on a schedule (daily/periodic) with no server to babysit | Remembering to run recurring checks or jobs yourself |
| Twitch | Know when followed channels go live or gain followers | Watching many channels for stream starts |

User-defined HTTP connectors (validated JSON specs, no executable code) cover
the long tail: any internal or third-party HTTP endpoint becomes a service
with the same trigger/action shape, so the table above is the built-in set,
not a ceiling.
