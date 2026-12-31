"""Exhaustive check on small portrait sessions. Run with Python 3.12 and Node 24."""

from copy import deepcopy
from itertools import combinations, permutations
import json
from math import factorial
from pathlib import Path
from random import Random
import subprocess

SEED = 170253
BATCH = """
import {solve} from './core.mjs';
import {readFileSync} from 'node:fs';
const jobs = JSON.parse(readFileSync(0, 'utf8'));
console.log(JSON.stringify(jobs.map(job => solve(job))));
"""


def scorer(job):
    """Sum gaps between successive appearances, independently for each party."""
    people = job["parties"]
    shots = job["shots"]
    groups = [set(shot["who"]) for shot in shots]
    change = [[job["base"] + job["move"] * sum(people[p]["size"] for p in a ^ b)
               for b in groups] for a in groups]

    def play(order):
        previous_end = {}
        time = total = 0
        for i, shot in enumerate(order):
            if i:
                time += change[order[i - 1]][shot]
            end = time + shots[shot]["seconds"]
            for p in groups[shot]:
                if people[p]["by"] and end > people[p]["by"]:
                    return None
                if p in previous_end:
                    total += people[p]["size"] * (time - previous_end[p])
                previous_end[p] = end
            time = end
        return time, total
    return play


def brute(job):
    play = scorer(job)
    n = len(job["shots"])
    feasible = set()
    for order in permutations(range(n)):
        score = play(order)
        if score is not None:
            feasible.add(score)
    front = []
    for t, w in sorted(feasible):
        if not front or w < front[-1][1]:
            front.append((t, w))
    if front:
        return front, 0
    # Among subsets of this size any infeasible one is a valid explanation.
    for k in range(1, n):
        for subset in combinations(range(n), k):
            if all(play(o) is None for o in permutations(subset)):
                return [], k
    return [], n


def check(job, report, expected):
    if not __debug__:
        raise RuntimeError("Run the verifier without -O")
    front, k = expected
    n = len(job["shots"])
    play = scorer(job)

    def indices(items, count):
        assert type(items) is list and len(items) == count
        assert all(type(x) is int and 0 <= x < n for x in items)
        assert len(set(items)) == count

    assert type(report["frontier"]) is list and len(report["frontier"]) == len(front)
    selected = -1
    for i, (point, score) in enumerate(zip(report["frontier"], front, strict=True)):
        assert type(point["finish"]) is int and type(point["wait"]) is int
        assert (point["finish"], point["wait"]) == score
        indices(point["order"], n)
        assert play(point["order"]) == score
        if score[0] <= job["limit"]:
            selected = i
    assert type(report["selected"]) is int and report["selected"] == selected
    indices(report["block"], k)
    if k:
        assert all(play(o) is None for o in permutations(report["block"]))


def make(casts, seconds, sizes, departures, base, move, limit):
    return {
        "parties": [{"name": f"P{i}", "size": size, "by": departures[i]}
                    for i, size in enumerate(sizes)],
        "shots": [{"title": f"S{i}", "seconds": seconds[i], "who": sorted(group)}
                  for i, group in enumerate(casts)],
        "base": base, "move": move, "limit": limit,
    }


def cases():
    # Three time/wait tradeoffs, with a cap equal to the middle finishing time.
    yield make([[0, 1, 3], [1, 2, 3], [1], [1, 2], [2, 3]],
               [10, 60, 30, 30, 60], [1]*4, [0]*4, 5, 5, 240)
    # Each shot can go first, but only the first two conflict.
    yield make([[0], [1], [2]], [20]*3, [1]*3, [39, 39, 0], 0, 0, 100)
    rng = Random(SEED)
    for n in range(1, 8):
        for rep in range(64):
            m = rng.randint(1, 8)
            casts = [set(rng.sample(range(m), rng.randint(1, m))) for _ in range(n)]
            for p in range(m):
                casts[rng.randrange(n)].add(p)
            seconds = [rng.randint(10, 90) for _ in range(n)]
            sizes = [rng.randint(1, 5) for _ in range(m)]
            job = make(casts, seconds, sizes, [0]*m, rng.randrange(16), rng.randrange(9), 1)
            order = rng.sample(range(n), n)
            play = scorer(job)
            times = [play(order[:i+1])[0] for i in range(n)]
            job["limit"] = (times[-1], times[-1]-1, sum(seconds), times[-1]+60)[rep % 4]
            for p, party in enumerate(job["parties"]):
                last = max(t for t, shot in zip(times, order) if p in casts[shot])
                if 16 <= rep < 36:
                    party["by"] = last
                elif 36 <= rep < 52 and rng.randrange(2):
                    party["by"] = last - 1
                elif rep >= 52:
                    party["by"] = rng.randint(1, times[-1])
            yield job


def negatives(jobs, reports, expected):
    changes = [
        (0, ("selected",), 2), (0, ("selected",), -1),
        (0, ("block",), [0]), (0, ("frontier", 0, "finish"), 236),
        (0, ("frontier", 1, "wait"), 0),
        (0, ("frontier", 2, "order"), [0, 2, 3, 1, 4]),
        (0, ("frontier", 0, "order"), [0, 2, 3, 1, 1]),
        (0, ("frontier", 0, "order"), [0, 2, 3, 1]),
        (0, ("frontier",), reports[0]["frontier"][:2]),
        (0, ("frontier",), reports[0]["frontier"][::-1]),
        (1, ("selected",), 0), (1, ("block",), []),
        (1, ("block",), [0, 2]), (1, ("block",), [0, 1, 2]),
        (1, ("block",), [0, 0]), (1, ("block",), [-1, 0]),
    ]
    for index, path, value in changes:
        report = deepcopy(reports[index])
        field = report
        for key in path[:-1]:
            field = field[key]
        field[path[-1]] = value
        try:
            check(jobs[index], report, expected[index])
        except AssertionError:
            continue
        raise ValueError(f"Corruption missed on case {index}, {path} = {value}")
    return len(changes)


def main():
    jobs = list(cases())
    out = subprocess.run(["node", "--input-type=module", "-e", BATCH],
                         cwd=Path(__file__).resolve().parent, input=json.dumps(jobs),
                         stdout=subprocess.PIPE, text=True, check=True, timeout=60)
    reports = json.loads(out.stdout)
    expected = []
    for i, (job, report) in enumerate(zip(jobs, reports, strict=True)):
        expected.append(brute(job))
        try:
            check(job, report, expected[-1])
        except Exception:
            print(json.dumps(dict(seed=SEED, case=i, job=job, report=report, oracle=expected[-1])))
            raise
    caught = negatives(jobs, reports, expected)
    print(json.dumps(dict(seed=SEED, jobs=len(jobs), seeded=len(jobs)-2,
                          full_orders=sum(factorial(len(j["shots"])) for j in jobs),
                          witnesses=sum(len(f) for f, _ in expected),
                          departure_conflicts=sum(k > 0 for _, k in expected),
                          over_cap=sum(bool(f) and f[0][0] > j["limit"]
                                       for j, (f, _) in zip(jobs, expected)),
                          corruptions_rejected=caught), sort_keys=True))


if __name__ == "__main__":
    main()
