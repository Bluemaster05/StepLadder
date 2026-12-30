# Load tests, December 2026 (SSD)

The same server as in the [hard drive tests](../2026-12-27-hdd/README.md) (8 CPUs, 16 GB of memory,
Sysbox, Docker install) after its storage moved to **SSDs**. The same tests ran again, plus new ones
for what limits it now. 86 tests, none failed.

- [report.html](report.html): 68 charts. The first 27 compare the two drives and show what limits the
  server now. Download it and open it in a browser.
- `data.tar.gz`: everything recorded, a folder per test.

```bash
mkdir -p hdd ssd
tar xzf ../2026-12-27-hdd/data.tar.gz -C hdd && tar xzf data.tar.gz -C ssd
python ../../scripts/charts.py ssd report.html hdd
```

## What the SSD changed

| | Hard drive | SSD | Times faster |
| --- | --- | --- | --- |
| Open 14 Docker shells at once | 122 s | 20 s | 6 |
| Grade 60 submissions at once, 6 slots | 3.65 min | 0.74 min | 4.9 |
| A Docker lab, idle server | 24 s | 12 s | 2 |
| A class of 20 with a real project grader (`cryoerp`), 6 slots | 1.9 min | 1.6 min | 1.2 |
| Page requests a second | 370 | 360 | No change |

How long submissions waited to start grading, typical and longest:

| Students | Slots | Hard drive | SSD |
| --- | --- | --- | --- |
| 40, the expected peak | 4 | 0 s, 16 s | 0 s, 11 s |
| | 6 | 0 s, 15 s | 0 s, 0 s |
| 120 | 4 | 4.7 min, 6.9 min | 62 s, 94 s |
| | 6 | 4.2 min, 6.3 min | 9 s, 28 s |
| 600 | 4 | 14 min, 23 min, half graded | 4.2 min, 6.2 min |
| | 6 | 14 min, 23 min, 59% graded | 3 min, 4.3 min |

One slot, the old default, is still too slow on an SSD: 40 students waited 5 minutes, and up to 9.

## What limits it now

1. **The CPU, for grading.** With 600 students and 6 slots, some work was waiting for the CPU 38% of the
   time (4% before) and for the drive 13% (51% before). From 6 to 8 slots, 150 submissions finish only
   9 seconds sooner.
2. **The CPU, for uploads in a rush.** With 60 students handing in at once, the slowest 5% of uploads
   took 0.4 s with 4 slots, 1 s with 6 and 2 s with 8. In a normal class of 120 it stayed under 0.15 s.
3. **The single API process, for reading pages.** Two processes answered twice as many requests. The
   slowest 5% took 0.16 s instead of 4.3 s with 2,400 people reading. A third made that 0.03 s.

With 1,500 students at twice normal speed, 1,553 of 1,937 submissions were graded, up from 295 of 1,474,
and no request timed out. The CPU was at 100% for most of it.

## Limits

6 grading slots, 3 playground slots, 2 CPU per grader and 6 shells are still a good choice. With 8
grading slots a class of 120 typically waited 0 s instead of 9 s, but the longest wait stayed about the
same, uploads in a rush were slower, and the project grader gained nothing.

## Read with care

- The app also got the fixes from the first round in between. None of them make grading faster.
- Most tests ran once. The bursts of 60 ran three times from 4 slots up, the bursts of 150 twice at 1.5 CPU.
- Upload times in a rush differ a lot between tests. That a second API process helps them is likely,
  not certain.
- Two of the 20 `cryoerp` submissions always take 40 s longer, on both drives.
- The logs had no errors or warnings, no containers were left behind, and every shell was recorded
  as closed by its teacher.
