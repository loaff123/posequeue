# PoseQueue

[Open the portrait planner](https://loaff123.github.io/posequeue/) · [简体中文](#简体中文)

Nine group photos take 12:40 at the fastest pace in the example. Allow 20 more seconds and combined waiting falls from 5,356 to 2,664 person-seconds. Three grandparents finish by 5:32, ahead of their 6:50 departure.

PoseQueue orders portraits for a single photographer. Enter the parties who appear together, time per shot, changeover assumptions and leave times. See every trade-off between finishing early and reducing the sum of individual waits. Pick one to print or export. A party can be one guest or a group that always moves together.

## Try it offline

Use Node 24. No packages, network, account or build step required.

```sh
node cli.mjs demo
node cli.mjs examples/wedding.json --csv > calls.csv
```

The first command returns a JSON report. In the example the selected index is 3 and the shot indices are `[6,2,5,0,7,4,8,3,1]`. To use the browser editor from a source checkout, run `python3 -m http.server 8080 --bind 127.0.0.1` and visit http://127.0.0.1:8080/. Use HTTP for ES modules. For static hosting copy only the seven site files listed in [release.py](release.py).

1. Select **12:40**, then **13:00**. Click a frame number or a shot title to see who needs to be ready. Times are offsets in minutes and seconds. Stripes mark idle time between appearances.
2. Open **Edit shot list**. Set the time limit to 759 seconds. The app reports the missing second. Try a 10-second leave time for the grandparents to see a conflicting set of shots.
3. Load the example again or enter your parties and tick them in each shot. **Save input** downloads JSON for another session. **Plan session** applies changes. CSV exports the selected option. Use aliases and protect downloaded lists. The page makes no uploads and does not retain edits after refresh.

## Input and output

Use [this complete example](examples/wedding.json). Input is UTF-8 JSON up to 64 KiB, with integers in seconds. Use distinct keys. A dash as the file argument reads standard input.

| Field | Meaning |
|---|---|
| parties | 1–30 entries with unique name, size 1–50, by 0–86400. Zero means no departure constraint. |
| shots | 1–14 entries with unique title, seconds 1–1800, who listing distinct zero-based party indices. Every shot and party must be used. |
| base, move | 0–300 per change plus 0–60 per individual entering or leaving. The first group starts assembled. |
| limit | 1–86400 for the whole session. No idle breaks. |

Names and titles are 1–48 UTF-16 units, trimmed and unique within their list after NFC normalization. Avoid control or formatting characters and spreadsheet formula prefixes. Import CSV explicitly as comma-separated text with double quotes. It contains one row per shot and per party. Each party column records membership as 0 or 1.

**Ready** is when the change before the first appearance begins. Allow travel time separately. **First** is the first exposure. **End** is the last exposure's end. Idle excludes initial setup, travel and all time in photos. A group of three waiting ten seconds contributes thirty person-seconds.

JSON contains the full frontier under departures, including options beyond the session limit. Each pair of finish and wait has one witness. The selected index minimizes waiting within the limit, then finish time. If it is −1, sheet is null and CSV fails. With an empty frontier, block gives one smallest set of shots that already violates departures. Invalid inputs and search limits exit nonzero.

## Evidence and limits

```sh
node --test test.mjs
python3 -B reference.py
node benchmark.mjs > measured.json
node benchmark.mjs 383 | node cli.mjs -
```

See [technical report](REPORT.md) for clean reproduction, browser tests, public benchmark, independent enumeration and raw measurements. On 384 simulated sessions the exact search reduced waiting in 139 cases relative to a multi-start greedy method and tied on 165. It also cost more CPU time. No field trial has validated the timing model. Guests must be able to join on demand. This optimizes total waiting, so check each person's wait. Large searches may stop at a work limit. [MIT licence](LICENSE).

## 简体中文

九组合影的模拟案例中，最快拍完需要 12 分 40 秒。如果多留 20 秒，全体来宾的累计等待从 5,356 人秒降至 2,664 人秒。祖辈三人在 5 分 32 秒就可以离场，早于 6 分 50 秒的限制。

PoseQueue 为单机位合影安排顺序。一起入镜、一起行动的人填在同一组。逐张勾选参与组，填入拍摄时长、换人时间、离场限制和总时限。可以比较不同拍完时间下最少需要等待多久，查看每组到位、首次入镜和离场时间，打印或导出通告单。

- 使用 Node 24，执行 `node cli.mjs demo` 离线运行。执行 `node cli.mjs examples/wedding.json --csv > calls.csv` 导出表格。无需安装运行依赖。
- 浏览器版可在源码目录运行 `python3 -m http.server 8080 --bind 127.0.0.1`，打开 http://127.0.0.1:8080/ 后选简体中文。先比较 12:40 和 13:00，再点照片编号查看人员。编辑清单时将总时限改为 759 秒，可复现差一秒的情况。刷新会清空修改，请先保存 JSON，建议使用代号。
- 输入格式见[示例](examples/wedding.json)。最多 14 张、30 组，每组 1–50 人。时间按整数秒输入，离场时间从开拍算起，0 表示不限。每次换人耗时等于固定秒数加进出总人数乘以每人用时。第一组需提前集合。
- “到位”指首次入镜前开始换人的时间。等待只计算首次入镜到最后拍完之间未在拍摄的时间。十人等一分钟合计十人分。若无可行方案，会提示至少应延长多久，或给出一组即使单独拍也无法满足离场要求的最小冲突照片集。
- 示例与对照均为模拟。尚无婚礼现场计时验证。模型假定来宾能按时到位，不计赶路和中途休息。总等待最少时仍可能有人等得很久，请逐人核对。搜索超限会明确报错。复现命令见上文，[技术报告](REPORT.md)包含假设和原始结果。
