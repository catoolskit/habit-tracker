import os
import unittest
import importlib.util

HAS_FLASK = importlib.util.find_spec('flask') is not None
if HAS_FLASK:
    os.environ.pop('DATABASE_URL', None)
    os.environ.pop('VAPID_PUBLIC_KEY', None)
    from app import app


@unittest.skipUnless(HAS_FLASK, 'Flask is installed from requirements.txt in the application environment')
class NotificationRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_public_vapid_key_endpoint_is_safe_when_unconfigured(self):
        response = self.client.get('/api/notifications/public-key')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {'publicKey': ''})

    def test_subscription_requires_authentication(self):
        response = self.client.post('/api/notifications/subscribe', json={})
        self.assertEqual(response.status_code, 401)

    def test_dispatch_requires_cron_secret(self):
        response = self.client.post('/api/notifications/dispatch')
        self.assertEqual(response.status_code, 401)

    def test_dispatch_is_disabled_even_when_scheduler_is_authorized(self):
        from unittest.mock import patch
        with patch.dict(os.environ, {'NOTIFICATION_CRON_SECRET': 'test-secret'}, clear=False):
            response = self.client.post('/api/notifications/dispatch', headers={'X-Cron-Secret': 'test-secret'})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()['disabled'])
        self.assertEqual(response.get_json()['sent'], 0)


if __name__ == '__main__':
    unittest.main()
