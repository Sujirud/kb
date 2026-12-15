# Search fixture

A vault of 39 notes in 8 topics, and the queries that test how search ranks them. Twenty notes are targets: `owner-queries.json` and `queries.json` each expect every one of them for one query. The other notes share their vocabulary, so a target has to beat its neighbours rather than unrelated notes.

| Topic | Targets | Neighbours |
| --- | --- | --- |
| networking | tcp-handshake, dns-resolution, https-tls, http-caching | tcp-congestion-control, udp, ip-subnet |
| security | public-key-cryptography, password-storage, two-factor-auth | hash-functions |
| programming | git-rebase, big-o-notation, recursion, javascript-event-loop | git-merge-conflict, promises-async-await, binary-search, sorting-algorithms |
| finance | compound-interest, inflation, index-fund, personal-income-tax | emergency-fund, mutual-fund-types, provident-fund |
| health | sleep-stages, intermittent-fasting | caffeine, circadian-rhythm |
| thai-language | royal-vocabulary | thai-tones, thai-consonant-classes |
| science | photosynthesis | cellular-respiration, greenhouse-effect |
| history | sukhothai-kingdom | ayutthaya-kingdom, thai-script |

Both lists come from this table, not from the notes, so their words are the topic's rather than the text's. `owner-queries.json` holds what the owner types to look for each target, which makes it the measure of search for real use. `queries.json` holds queries that each test a hard case: Thai written without spaces, colloquial questions, Thai mixed with English, acronyms, transliterations, shortened names, paraphrases, and sara am typed as nikhahit and sara aa. Every query says what it tests, and at least 90% of each list must find its note in the top 5.

`punctuated.json` holds queries with dots and dashes, which browsers' word breaking splits differently; every one must find its note in the top 5. No note has aliases. Every note has tags, often words its text never uses, and the search for each tag must find every note that has it.
