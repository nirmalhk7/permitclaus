import unittest
import catalog

class Sources(unittest.TestCase):
    def test_zones(self):
        url = 'https://codelibrary.amlegal.com/codes/san_francisco/latest/sf_planning/0-0-0-111'
        data = [dict(zoning='CMUO', districtna='Mixed use', codesectio='TBD',url=url),
                dict(zoning='P',url=url),dict(zoning='BAD',url='https://example.com')]
        rows = list(catalog.districts(data,'zoning'))
        self.assertEqual([r['zone'] for r in rows],['CMUO','P'])
        self.assertNotIn('TBD',rows[0]['title'])
        self.assertEqual(rows[0]['url'],url)
    def test_follow_official_bulletins_only(self):
        self.assertTrue(catalog.follow('https://sfplanning.org/resource/zoning-administrator-bulletin-5'))
        self.assertFalse(catalog.follow('https://example.org/resource/zoning-administrator-bulletin-5'))
    def test_publisher_index(self):
        rows=list(catalog.publisher())
        self.assertTrue(any('§134 ' in r['title'] and 'rear' in r['title'] for r in rows))
        self.assertTrue(any('§830 ' in r['title'] and 'cmuo' in r['title'] for r in rows))
        self.assertTrue(all(r['url'].startswith('https://codelibrary.amlegal.com/') for r in rows))
    def test_archive_navigation(self):
        rows=[r for r in catalog.publisher() if r['kind']=='archive']
        for section in ['150','201','303','701']:
            item=next(r for r in rows if '§'+section+' ' in r['title'])
            self.assertIn('2026-01-01',item['title'])
            self.assertNotIn('/latest/',item['origin'])
            self.assertIn('/latest/',item['url'])
        self.assertEqual(len(rows),len(set(r['title'].split('§')[1].split(' ')[0] for r in rows)))
    def test_directories(self):
        page = '<a href="/documents/rules.pdf">ADU <b>Rules</b></a><a href="https://spam.example/evil.pdf">Spam</a>'
        rows = list(catalog.documents('https://www.sf.gov/topics--building-permits',page))
        self.assertEqual([(r['title'],r['url']) for r in rows],[('ADU Rules','https://www.sf.gov/documents/rules.pdf')])
    def test_sheet_description(self):
        page='<p><a href="/e.pdf">E-01</a><br/>Electrical plan review</p>'
        self.assertIn('Electrical plan review',next(catalog.documents('https://www.sf.gov/',page))['title'])
    def test_exclude_news_and_unrelated_permits(self):
        self.assertTrue(catalog.relevant('https://sfplanning.org/permit/conditional-use'))
        self.assertTrue(catalog.relevant('https://www.sf.gov/topics--building-permits'))
        self.assertFalse(catalog.relevant('https://www.sf.gov/dog-permit'))
        self.assertFalse(catalog.relevant('https://www.sf.gov/food-permit-application-forms'))
        self.assertFalse(catalog.relevant('https://sfplanning.org/event/zoning-variance-hearing'))
if __name__=='__main__': unittest.main()
