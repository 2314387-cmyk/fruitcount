from collections import defaultdict


class TrackCounter:
    def __init__(self, names, min_hits=3, line=None, min_best=None):
        self.names = names; self.min_hits = min_hits; self.line = line
        self.min_best = min_best
        self.hits = defaultdict(int); self.votes = defaultdict(lambda: defaultdict(float))
        self.first = {}; self.last = {}; self.prev_c = {}; self.crossed = set(); self.best = {}

    def update(self, frame_idx, ids, boxes, clss, confs, w, h):
        for tid, b, c, s in zip(ids, boxes, clss, confs):
            tid = int(tid); self.hits[tid] += 1; self.votes[tid][int(c)] += float(s)
            self.first.setdefault(tid, frame_idx); self.last[tid] = frame_idx
            if s > self.best.get(tid, (0,))[0]: self.best[tid] = (float(s), frame_idx, [float(v) for v in b])
            if self.line:
                axis, pos = self.line
                c_now = ((b[0] + b[2]) / 2 / w) if axis == "x" else ((b[1] + b[3]) / 2 / h)
                p = self.prev_c.get(tid)
                if p is not None and (p - pos) * (c_now - pos) <= 0 and p != c_now:
                    self.crossed.add(tid)
                self.prev_c[tid] = c_now

    def tracks(self):
        out = []
        for tid, n in self.hits.items():
            if n < self.min_hits: continue
            if self.line and tid not in self.crossed: continue
            v = self.votes[tid]; c = max(v, key=v.get); tot = sum(v.values())
            if self.min_best and self.best[tid][0] < self.min_best(c): continue
            out.append(dict(id=tid, cls=c, name=self.names[c], frames=n, first=self.first[tid],
                            last=self.last[tid], vote_share=round(v[c] / tot, 3),
                            best_frame=self.best[tid][1], best_box=self.best[tid][2]))
        return sorted(out, key=lambda t: t["first"])
