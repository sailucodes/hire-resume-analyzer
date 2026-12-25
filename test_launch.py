import unittest
from unittest.mock import patch

import launch


class LauncherTests(unittest.TestCase):
    @patch("launch.webbrowser.open")
    @patch("werkzeug.serving.make_server")
    @patch("launch.http.client.HTTPConnection")
    def test_reuses_running_app(self, connect, make_server, open_browser):
        response = connect.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = b"<title>H.I.R.E.</title>"
        launch.main()
        make_server.assert_not_called()
        open_browser.assert_called_once_with(launch.URL)

    @patch("launch.webbrowser.open")
    @patch("werkzeug.serving.make_server")
    @patch("launch.http.client.HTTPConnection")
    def test_starts_local_server(self, connect, make_server, open_browser):
        from app import app

        connect.return_value.request.side_effect = ConnectionRefusedError
        launch.main()
        make_server.assert_called_once_with("127.0.0.1", 5050, app, threaded=True)
        open_browser.assert_called_once_with(launch.URL)
        make_server.return_value.__enter__.return_value.serve_forever.assert_called_once()

    @patch("launch.http.client.HTTPConnection")
    def test_does_not_reuse_another_app(self, connect):
        response = connect.return_value.getresponse.return_value
        response.status = 200
        response.read.return_value = b"Unrelated app"
        with self.assertRaisesRegex(RuntimeError, "5050"):
            launch.already_running()
