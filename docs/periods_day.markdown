---
layout: post
title: "periods.day"
nav_order: 10
description: "A period tracker with no account and no database: the whole cycle lives in the link. How a year of period days fits in 46 characters."
summary: "A private period tracker that stores your cycle in the link."
date: 2026-12-04 00:00:00 +0100
categories:
---

# periods.day

A free period tracker that doesn't collect your data. Tap your period days on a calendar to get your cycle phases, fertile window and next period, then share them as an anonymized, private link.

[Open periods.day](https://periods.day){: .btn .btn-primary } [Source code on GitHub](https://github.com/oulianov/periods.day){: .btn }

## Why I made it

Cycle data is some of the most personal health data there is, yet most period apps want an account, keep your history on their servers and share it with analytics and ad partners.

I wanted a tracker with no account, no database, no cookies and no analytics, that still lets you come back later and share your cycle. Without a database, the data has to live somewhere: in the link.

## The link is the database

Every tap on the calendar rewrites the page's address:

```
https://periods.day/en#cycle=AwAAAAAClJkBBQ
```

The part after the `#`, the *fragment*, never leaves your computer. Browsers keep it to themselves and only request `/en`, so it's in no packet on the internet. The server, a proxy like Cloudflare, your internet provider, the café Wi-Fi or someone sniffing the network can see that you visit periods.day, but not the fragment, so not your dates.

So the link does everything a database would:

- **Saving** is bookmarking it.
- **Sharing** is sending it. The other person gets a copy: their changes never touch yours.
- **Privacy** is built in: there's nothing on a server to leak, sell or hand over.

The catch: your data is wherever the link is, in your browser history, your bookmarks and every chat you pasted it in. Like a crypto wallet's private key, whoever has it can read your cycle, so keep it safe.

And since links get pasted into apps that cut long ones, it must stay short, even after years of use. That's the rest of this page.

## Fitting a cycle into a link

To store this data efficiently, periods.day uses the best practices of compression algorithms. After a year of tracking, the link is **about 30 times shorter** than a plain JSON list of dates, and **34 times shorter** after five years:

![Link length after 1 month, 3 months, 6 months, 1 year, 2 years, 5 years and 10 years of tracking. A JSON list of dates in a URL takes 79, 345, 687, 1,314, 2,606, 6,216 and 12,372 characters; the same JSON in Base64 71, 314, 626, 1,198, 2,376, 5,670 and 11,286; periods.day 12, 20, 28, 44, 79, 180 and 354]({{ site.baseurl }}/assets/periods-day/link-length.svg)

This is a realistic history, with cycles of 26 to 31 days and periods of 4 to 6 days. Base64 barely helps: it's an encoding, not a compression, and only saves escaping the JSON's quotes and commas.

The trick is to stop seeing a list of dates. Period days are a time series with a strong shape: runs of a few consecutive days, coming back about every 4 weeks. So instead of the dates, periods.day stores the shape: where each run starts, how long it lasts, and the gap to the next one. That's two small numbers a month.

![Three periods on a calendar, October 5th to 9th, November 2nd to 6th and December 1st to 4th, 2026, stored as their shape: the first one starts on October 5th (3 bytes) and lasts 5 days, the next one comes 24 days later and lasts 5 days, the last one 25 days later and lasts 4 days (1 byte each). With the version and settings, that's 14 bytes, and a 19-character link]({{ site.baseurl }}/assets/periods-day/compression-steps.svg)

Here's how it works, in 5 steps.

### 1. The settings: 5 bytes

The link starts with 5 small numbers, one byte each: the format version, your goal (0 none, 1 trying for a baby, 2 avoiding pregnancy), then your cycle length, period length and ovulation day, where 0 means "automatic".

### 2. Dates become numbers

A date becomes a count of days since January 1st, 2000: November 2nd, 2026 is day 9,802. Only the first date is stored this way. Everything after it is stored as a distance from what came before, so the numbers stay small.

### 3. Store each period, not each day

A period is a run of days in a row. Instead of 5 dates, periods.day stores its length, 5, then the gap until the next period, like 24 days. Each period costs 2 numbers, however long it is.

Scattered days are the exception. Some people only log the first day of each period and don't bother adding every bleeding day, and spotting shows up as single days too: each one would be a run of 1 day. So periods.day also tries storing the distance from each day to the next, and keeps the shorter of the two. A format byte says which one it used: 1 for day by day, 2 for runs.

### 4. Small numbers take 1 byte

Numbers are written as *varints*, like in Protocol Buffers: up to 127 takes 1 byte, bigger numbers take more. Gaps and lengths are small, so they take 1 byte each. Only the first date takes 3. It's doubled first, so dates before 2000 also work: they become odd numbers.

### 5. Bytes become text

*Base64url* turns every 3 bytes into 4 characters that are safe in a link: letters, digits, `-` and `_`.

## Caveats

- **Nothing syncs.** Days added on your phone don't reach the link on your laptop: open the newest link, or share a new one.
- **Lose the link, lose the data.** There's no account to recover it from, by design.
