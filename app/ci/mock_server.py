# Máy chủ giả cho CI: trả lời như máy chủ FruitCount thật (máy ảo gọi 10.0.2.2:8000).
# /api/health → thông tin model; POST /api/analyze/image → kết quả mẫu 130 quả hồng (frontend/sample/hong_mau.json).
import http.server, json, os
SAMPLE = os.path.join(os.path.dirname(__file__), '..', '..', 'frontend', 'sample', 'hong_mau.json')
class H(http.server.BaseHTTPRequestHandler):
    def send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        if self.path.startswith("/api/health"):
            return self.send(200, {"ok": True, "model": "best.pt + carot.pt", "crops": ["cacao", "hong", "dau", "carot"]})
        self.send(404, {"detail": "Not Found"})
    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0); data = self.rfile.read(n)
        print("POST", self.path, n, "byte", flush=True)
        if self.path.startswith("/api/analyze/image"):
            r = json.load(open(SAMPLE, encoding="utf-8")); r["ms"] = 850; r["model"] = "máy chủ giả CI"
            return self.send(200, r)
        self.send(404, {"detail": "Not Found"})
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("0.0.0.0", 8000), H).serve_forever()
