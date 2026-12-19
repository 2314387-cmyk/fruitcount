# Máy chủ giả cho CI: trả /api/health như máy chủ FruitCount thật để app tự tìm thấy (máy ảo gọi 10.0.2.2:8000).
import http.server, json
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"ok": True, "model": "best.pt + carot.pt", "crops": ["cacao", "hong", "dau", "carot"]} if self.path.startswith("/api/health") else {"detail": "Not Found"}).encode()
        self.send_response(200 if self.path.startswith("/api/health") else 404)
        self.send_header("Content-Type", "application/json"); self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("0.0.0.0", 8000), H).serve_forever()
