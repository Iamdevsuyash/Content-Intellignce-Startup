# Feedback log: how to keep it, and a capture form

The graded artefact is a **Google Sheet** with the columns below, newest entry first. Import
[04_Feedback_Log.csv](04_Feedback_Log.csv) (File, Import, Replace spreadsheet). It already holds the
five rows the team could document (Umang Derma three, Eye One Optician two); every row must be a real partner statement. Needs 2+ entries per partner, evidence on every Shipped row.

| Column | Rule |
|---|---|
| Date | Date they said it |
| Partner and person | "Partner A, Dr. X (owner)" |
| What they said (their words) | A direct quote, translated if needed and marked as such |
| Type | Bug, Feature, Usability, Data or integration, Pricing or business |
| Decision | Shipped, In progress, Planned, or Won't do (with the reason) |
| Shipped on | Date |
| Evidence | Commit or PR link, or screenshot |
| Partner's reaction | What they said after |

"Won't do" with a clear reason is good judgement (for example, only one partner asked). Feedback you go looking
for counts: sit with a partner while they use the product and write down every place they got stuck.

## Sit-with-partner session sheet (paper or phone notes)

```
Date:            Partner / person (role):
Observer:        Task given (e.g. "make a post for tomorrow's offer"):
Where did they hesitate or ask "what do I tap?"  (screen, time stuck):
What did they say, word for word:
What did they try that did not work:
What did they ask for that does not exist:
Did they finish alone?  yes / no / with help
Language they used (English / Hindi):
Follow-up we will do, and by when:
```

Each session should become one or more rows the same day. Log fixes within a day of shipping and link the commit.
