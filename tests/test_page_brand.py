from html.parser import HTMLParser
from pathlib import Path
import unittest


DIST = Path(__file__).resolve().parents[1] / "dist"


class PageBrand(HTMLParser):
    """Collect the shared identity as it appears before any page scripts run."""

    def __init__(self):
        super().__init__()
        self.title = ""
        self.in_title = False
        self.in_header = False
        self.in_footer = False
        self.in_menu = False
        self.in_menu_link = False
        self.menu_labels = []
        self.footer_links = []
        self.header_logos = []
        self.footer_logos = []
        self.icons = []
        self.stylesheets = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = attrs.get("class", "").split()
        if tag == "title":
            self.in_title = True
        elif tag == "header":
            self.in_header = "jb-mast" in classes
        elif tag == "footer":
            self.in_footer = "jb-footer" in classes
        elif tag == "nav":
            self.in_menu = self.in_header and "jb-primary" in classes
        elif tag == "a":
            if self.in_menu:
                self.in_menu_link = True
                self.menu_labels.append("")
            if self.in_footer:
                self.footer_links.append(attrs["href"])
        elif tag == "img" and self.in_header:
            self.header_logos.append(attrs["src"])
        elif tag == "img" and self.in_footer:
            self.footer_logos.append(attrs["src"])
        elif tag == "link" and attrs.get("rel") == "icon":
            self.icons.append(attrs["href"])
        elif tag == "link" and attrs.get("rel") == "stylesheet":
            self.stylesheets.append(attrs["href"])

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        elif tag == "header":
            self.in_header = False
        elif tag == "footer":
            self.in_footer = False
        elif tag == "nav":
            self.in_menu = False
        elif tag == "a":
            self.in_menu_link = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data
        if self.in_menu_link:
            self.menu_labels[-1] += data


class PublicPageBrandTest(unittest.TestCase):
    def test_every_entry_point_uses_the_same_identity_and_navigation(self):
        for file in sorted(DIST.glob("*.html")):
            with self.subTest(page=file.name):
                page = PageBrand()
                page.feed(file.read_text(encoding="utf-8"))
                self.assertTrue(page.title.startswith("짜봄 · "))
                self.assertEqual(page.icons, ["jjabom-icon.svg"])
                self.assertEqual(page.header_logos, ["jjabom-logo.svg"])
                self.assertEqual(page.footer_logos, ["jjabom-logo.svg"])
                self.assertIn("brand.css", page.stylesheets)
                self.assertEqual(page.menu_labels, ["학교 기본정보", "학사일정", "교과 시수", "전담시간표", "사용법"])
                self.assertIn("https://github.com/ll7098ll/jjabom", page.footer_links)
                self.assertIn("mailto:ll7098ll@bonggokcho.com", page.footer_links)
                policy = "#policy" if file.name == "privacy.html" else "privacy.html"
                self.assertIn(policy, page.footer_links)
