# Máy chủ web chạy thử: tắt bộ nhớ đệm để trình duyệt luôn lấy bản code mới nhất.
import http.server, os, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'frontend'))
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
H.extensions_map['.js'] = 'text/javascript'
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5500
print(f'FruitCount: http://localhost:{port}  (Ctrl+C để dừng)')
http.server.ThreadingHTTPServer(('', port), H).serve_forever()
