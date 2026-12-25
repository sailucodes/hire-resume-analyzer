"""Open the local app once it is listening, or reuse an existing instance."""
import http.client
import webbrowser

HOST = "127.0.0.1"
PORT = 5050
URL = f"http://{HOST}:{PORT}/"


def already_running():
    connection = http.client.HTTPConnection(HOST, PORT, timeout=3)
    try:
        connection.request("GET", "/")
        response = connection.getresponse()
        if response.status == 200 and b"H.I.R.E." in response.read(8192):
            return True
    except ConnectionRefusedError:
        return False
    finally:
        connection.close()
    raise RuntimeError(f"Another app is using port {PORT}. Close it and try again.")


def main():
    if already_running():
        webbrowser.open(URL)
        return

    print("Loading the H.I.R.E. models...", flush=True)
    from werkzeug.serving import make_server
    from app import app

    with make_server(HOST, PORT, app, threaded=True) as server:
        print(f"Open {URL} and keep this window open. Press Ctrl+C to stop.", flush=True)
        webbrowser.open(URL)
        server.serve_forever()


if __name__ == "__main__":
    main()
