import re
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import build_site


class BuildSiteTests(unittest.TestCase):
    def test_entry_page_and_dependencies_share_a_content_revision(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            pdf = root / "pdfjs"
            modules = pdf / "legacy/build"
            modules.mkdir(parents=True)
            (pdf / "LICENSE").write_text("Fixture license", encoding="utf-8")
            (modules / "pdf.min.mjs").write_text("export const reader = 1;", encoding="utf-8")
            worker = modules / "pdf.worker.min.mjs"
            worker.write_text("export const worker = 1;", encoding="utf-8")

            out = root / "public"
            with patch.object(build_site, "pdf", pdf):
                build_site.build(out)
                first = (out / "index.html").read_text(encoding="utf-8")
                match = re.search(r'src="\./(assets/[a-f0-9]{16})/online\.js"', first)
                self.assertIsNotNone(match)
                bundle = match.group(1)
                for filename in ("static/app.css", "static/mark.svg", "pdfjs-LICENSE.txt"):
                    self.assertIn(f"./{bundle}/{filename}", first)
                for filename in ("online.js", "analysis.js", "semantic.json", "aliases.txt",
                                 "fields.txt", "pdf.js", "pdf.worker.js"):
                    self.assertTrue((out / bundle / filename).is_file(), filename)

                build_site.build(out)
                self.assertEqual(first, (out / "index.html").read_text(encoding="utf-8"))
                worker.write_text("export const worker = 2;", encoding="utf-8")
                build_site.build(out)
                updated = (out / "index.html").read_text(encoding="utf-8")
                self.assertRegex(updated, r'src="\./assets/[a-f0-9]{16}/online\.js"')
                self.assertNotIn(bundle, updated)
