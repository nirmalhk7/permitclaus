import unittest
import catalog

class Sources(unittest.TestCase):
    def test_agency_sources(self):
        works='<a href="/services/permits/street-space">Street Space</a><a href="//other.org/services/permits/bad">bad</a>'
        fire='<br>2.04 &nbsp;<a href="https://sf-fire.org/media/4169">Fire Sprinkler Submittals</a><a href="/settings">settings</a>'
        plan='<a href="https://www.sf.gov/get-a-fire-alarm-permit">Get a Fire Alarm Permit</a>'
        rows=[r for key,page in [('works',works),('fire',fire),('plancheck',plan)]
              for r in catalog.documents(catalog.PAGES[key],page)]
        self.assertEqual(len(rows),3)
        self.assertIn('Street Space',rows[0]['title'])
        self.assertEqual(rows[0]['url'],'https://sfpublicworks.org/services/permits/street-space')
        self.assertIn('2.04',rows[1]['title'])
        self.assertIn('2025',rows[1]['title'])
        self.assertIn('Fire Alarm',rows[2]['title'])

    def test_split_bulletin_title(self):
        page='5.05&nbsp; S<a href="/media/3999">ignage for Buildings</a>'
        self.assertIn('5.05 Signage',next(catalog.documents(catalog.PAGES['fire'],page))['title'])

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
    def test_project_guides_from_the_two_official_sitemaps(self):
        for source in ['apply-reroofing-permit','apply-kitchen-or-bath-remodel-permit',
                       'comply-floodplain-management-requirements','building-occupancy-classes',
                       'step-by-step--get-otc-permit-your-commercial-project']:
            self.assertTrue(catalog.relevant(catalog.SF+source),source)
        for source in ['resource/decks-and-roof-decks','window-replacement','residential-expansion-threshold']:
            self.assertTrue(catalog.relevant(catalog.PLANNING+source),source)
        for path in ['noticed-permits-september-29-2026','get-dog-walking-permit','625-permitsf-customer-forum',
                     'apply-reroofing-permit-feedback','get-residential-parking-permit']:
            self.assertFalse(catalog.relevant(catalog.SF+path))
        self.assertFalse(catalog.relevant('https://example.org/apply-reroofing-permit'))
    def test_exclude_news_and_unrelated_permits(self):
        self.assertTrue(catalog.relevant('https://sfplanning.org/permit/conditional-use'))
        self.assertTrue(catalog.relevant('https://www.sf.gov/topics--building-permits'))
        self.assertFalse(catalog.relevant('https://www.sf.gov/dog-permit'))
        self.assertFalse(catalog.relevant('https://www.sf.gov/food-permit-application-forms'))
        self.assertFalse(catalog.relevant('https://sfplanning.org/event/zoning-variance-hearing'))
if __name__=='__main__': unittest.main()
