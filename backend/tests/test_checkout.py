import pytest
import base64
import io
from PIL import Image
from backend.app import create_app

def get_test_photo_base64():
    img = Image.new('RGB', (100, 100), color=(146, 0, 30))
    buf = io.BytesIO()
    img.save(buf, format='JPEG', quality=85)
    raw_b64 = base64.b64encode(buf.getvalue()).decode('utf-8')
    return f"data:image/jpeg;base64,{raw_b64}"

SAMPLE_PHOTO = get_test_photo_base64()

@pytest.fixture
def client(tmp_path):
    test_db_file = tmp_path / "test_checkout.db"
    test_db_url = f"sqlite:///{test_db_file}"

    app = create_app('development', db_url=test_db_url)
    app.config['TESTING'] = True
    app.config['JWT_SECRET_KEY'] = 'super-secret-test-key-32-chars-long'
    app.config['UPLOAD_FOLDER'] = str(tmp_path / "photos")

    with app.test_client() as client:
        yield client

def test_checkout_by_id_success(client):
    login_res = client.post('/api/v1/auth/login', json={'username': 'petugas', 'password': 'Petugas123!'})
    token = login_res.get_json()['data']['access_token']

    checkin_res = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Siti Rahmawati',
        'institution': 'Kemendikbud',
        'purpose': 'Konsultasi',
        'no_pass': '01',
        'photo_base64': SAMPLE_PHOTO
    })
    assert checkin_res.status_code == 201
    visitor_id = checkin_res.get_json()['data']['id_visitor']

    # Verify unauthorized checkout returns 401
    unauth_res = client.post(f'/api/v1/visitors/{visitor_id}/checkout')
    assert unauth_res.status_code == 401

    auth_headers = {'Authorization': f'Bearer {token}'}
    premature_checkout = client.post(f'/api/v1/visitors/{visitor_id}/checkout', headers=auth_headers)
    assert premature_checkout.status_code == 400

    approve_res = client.post(f'/api/v1/visitors/{visitor_id}/approve', headers=auth_headers)
    assert approve_res.status_code == 200

    checkout_res = client.post(f'/api/v1/visitors/{visitor_id}/checkout', json={
        'notes': 'Selesai konsultasi'
    }, headers=auth_headers)
    assert checkout_res.status_code == 200
    res_data = checkout_res.get_json()
    assert res_data['success'] is True
    assert res_data['data']['visitor']['check_out_at'] is not None
    assert res_data['data']['pass']['status'] == 'AVAILABLE'

    repeat_res = client.post(f'/api/v1/visitors/{visitor_id}/checkout', headers=auth_headers)
    assert repeat_res.status_code == 400
    assert 'sudah check-out' in repeat_res.get_json()['message']

def test_checkout_by_pass_number(client):
    login_res = client.post('/api/v1/auth/login', json={'username': 'petugas', 'password': 'Petugas123!'})
    token = login_res.get_json()['data']['access_token']
    auth_headers = {'Authorization': f'Bearer {token}'}

    checkin_res = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Ahmad Fauzi',
        'institution': 'Universitas Indonesia',
        'purpose': 'Kunjungan',
        'no_pass': '02',
        'photo_base64': SAMPLE_PHOTO
    })
    assert checkin_res.status_code == 201
    visitor_id = checkin_res.get_json()['data']['id_visitor']

    approve_res = client.post(f'/api/v1/visitors/{visitor_id}/approve', headers=auth_headers)
    assert approve_res.status_code == 200

    checkout_res = client.post('/api/v1/visitors/checkout', json={
        'no_pass': '02'
    }, headers=auth_headers)
    assert checkout_res.status_code == 200
    res_data = checkout_res.get_json()
    assert res_data['success'] is True
    assert res_data['data']['pass']['no_pass'] == '02'
    assert res_data['data']['pass']['status'] == 'AVAILABLE'
    assert res_data['data']['visitor']['fullname'] == 'Ahmad Fauzi'

def test_checkout_triggers_app_notification(client):
    login_res = client.post('/api/v1/auth/login', json={'username': 'petugas', 'password': 'Petugas123!'})
    token = login_res.get_json()['data']['access_token']
    auth_headers = {'Authorization': f'Bearer {token}'}

    # 1. Checkin visitor
    checkin_res = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Hendra Notifikasi',
        'institution': 'PT Notif Jaya',
        'purpose': 'Uji Notifikasi',
        'no_pass': '03',
        'photo_base64': SAMPLE_PHOTO
    })
    assert checkin_res.status_code == 201
    visitor_id = checkin_res.get_json()['data']['id_visitor']

    # 2. Approve
    client.post(f'/api/v1/visitors/{visitor_id}/approve', headers=auth_headers)

    # 3. Checkout
    checkout_res = client.post(f'/api/v1/visitors/{visitor_id}/checkout', headers=auth_headers)
    assert checkout_res.status_code == 200

    # 4. Fetch notifications to verify CHECKOUT AppNotification exists
    notif_res = client.get('/api/v1/settings/notifications', headers=auth_headers)
    assert notif_res.status_code == 200
    notifs = notif_res.get_json()['data']
    checkout_notif = next((n for n in notifs if n['type'] == 'CHECKOUT'), None)
    assert checkout_notif is not None
    assert 'Hendra Notifikasi' in checkout_notif['message']
