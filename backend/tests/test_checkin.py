import pytest
import base64
import io
from PIL import Image
from backend.app import create_app
from backend.app.models.base import init_db, Base, get_db_session
from backend.app.models.entities import Pass

def get_test_photo_base64():
    # Generate a real 100x100 RGB image and save as JPEG
    img = Image.new('RGB', (100, 100), color=(146, 0, 30))
    buf = io.BytesIO()
    img.save(buf, format='JPEG', quality=85)
    raw_b64 = base64.b64encode(buf.getvalue()).decode('utf-8')
    return f"data:image/jpeg;base64,{raw_b64}"

SAMPLE_PHOTO_BASE64 = get_test_photo_base64()

@pytest.fixture
def client(tmp_path):
    test_db_file = tmp_path / "test.db"
    test_db_url = f"sqlite:///{test_db_file}"

    app = create_app('development', db_url=test_db_url)
    app.config['TESTING'] = True
    app.config['JWT_SECRET_KEY'] = 'super-secret-test-key-32-chars-long'
    app.config['UPLOAD_FOLDER'] = str(tmp_path / "photos")

    with app.test_client() as client:
        yield client

def test_checkin_success(client):
    # Login as petugas
    login_res = client.post('/api/v1/auth/login', json={
        'username': 'petugas',
        'password': 'Petugas123!'
    })
    token = login_res.get_json()['data']['access_token']

    # Process checkin
    checkin_data = {
        'fullname': 'Budi Santoso',
        'institution': 'PT Teknologi Bangsa',
        'representing': 'Divisi IT',
        'purpose': 'Rapat koordinasi teknis',
        'no_pass': '01',
        'photo_base64': SAMPLE_PHOTO_BASE64
    }

    res = client.post('/api/v1/visitors/checkin', json=checkin_data, headers={
        'Authorization': f'Bearer {token}'
    })
    assert res.status_code == 201
    data = res.get_json()
    assert data['success'] is True
    assert data['data']['fullname'] == 'Budi Santoso'
    assert data['data']['no_pass'] == '01'
    assert 'capture_id' in data['data']

def test_checkin_duplicate_pass_rejection(client):
    # Login as petugas
    login_res = client.post('/api/v1/auth/login', json={
        'username': 'petugas',
        'password': 'Petugas123!'
    })
    token = login_res.get_json()['data']['access_token']

    checkin_data = {
        'fullname': 'Tamu Pertama',
        'institution': 'Instansi Pertama',
        'purpose': 'Kunjungan',
        'no_pass': '02',
        'photo_base64': SAMPLE_PHOTO_BASE64
    }
    res1 = client.post('/api/v1/visitors/checkin', json=checkin_data, headers={
        'Authorization': f'Bearer {token}'
    })
    assert res1.status_code == 201

    # Second visitor attempts to use the SAME pass '02' while first is active
    checkin_data_2 = {
        'fullname': 'Tamu Kedua',
        'institution': 'Instansi Kedua',
        'purpose': 'Kunjungan',
        'no_pass': '02',
        'photo_base64': SAMPLE_PHOTO_BASE64
    }
    res2 = client.post('/api/v1/visitors/checkin', json=checkin_data_2, headers={
        'Authorization': f'Bearer {token}'
    })
    assert res2.status_code == 400
    assert 'sedang tidak tersedia' in res2.get_json()['message']

def test_checkin_requires_photo(client):
    login_res = client.post('/api/v1/auth/login', json={
        'username': 'petugas',
        'password': 'Petugas123!'
    })
    token = login_res.get_json()['data']['access_token']

    bad_data = {
        'fullname': 'Tamu Tanpa Foto',
        'institution': 'Instansi Uji',
        'purpose': 'Uji Validasi',
        'no_pass': '03',
        'photo_base64': ''
    }
    res = client.post('/api/v1/visitors/checkin', json=bad_data, headers={
        'Authorization': f'Bearer {token}'
    })
    assert res.status_code == 422

def test_visitor_photo_protection(client):
    # 1. Login as petugas
    login_res = client.post('/api/v1/auth/login', json={'username': 'petugas', 'password': 'Petugas123!'})
    token = login_res.get_json()['data']['access_token']

    # 2. Check-in visitor with photo
    checkin_res = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Tamu Terlindungi',
        'institution': 'Instansi Uji',
        'purpose': 'Uji Foto',
        'no_pass': '04',
        'photo_base64': SAMPLE_PHOTO_BASE64
    })
    assert checkin_res.status_code == 201
    visitor_id = checkin_res.get_json()['data']['id_visitor']

    # 3. Unauthenticated request MUST return 401
    unauth_res = client.get(f'/api/v1/visitors/{visitor_id}/photo')
    assert unauth_res.status_code == 401

    # 4. Authenticated request with Bearer header MUST return 200
    auth_header_res = client.get(
        f'/api/v1/visitors/{visitor_id}/photo',
        headers={'Authorization': f'Bearer {token}'}
    )
    assert auth_header_res.status_code == 200
    assert auth_header_res.mimetype == 'image/jpeg'

    # 5. Authenticated request with query string token MUST return 200
    auth_query_res = client.get(f'/api/v1/visitors/{visitor_id}/photo?token={token}')
    assert auth_query_res.status_code == 200
    assert auth_query_res.mimetype == 'image/jpeg'


def test_public_checkin_skips_pass_still_held_by_visitor(client):
    from backend.app.models.entities import Visitor

    # Kartu 01 berstatus AVAILABLE tetapi masih terikat tamu PENDING (data tidak sinkron).
    db = get_db_session()
    try:
        pass_01 = db.query(Pass).filter(Pass.no_pass == '01').first()
        db.add(Visitor(id_pass=pass_01.id_pass, fullname='Tamu Lama', status='PENDING', capture_id='x.jpg'))
        db.commit()
    finally:
        db.close()

    available = client.get('/api/v1/pass/available').get_json()
    assert '01' not in [p['no_pass'] for p in available['data']]

    res = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Tamu Kiosk',
        'institution': 'Instansi Kiosk',
        'purpose': 'Kunjungan Kiosk',
        'photo_base64': SAMPLE_PHOTO_BASE64,
    })
    assert res.status_code == 201, res.get_json()
    assert res.get_json()['data']['no_pass'] == '02'


def test_checkin_duplicate_name_blocked(client):
    login_res = client.post('/api/v1/auth/login', json={'username': 'petugas', 'password': 'Petugas123!'})
    token = login_res.get_json()['data']['access_token']
    auth_headers = {'Authorization': f'Bearer {token}'}

    # 1. First checkin with pass 05
    res1 = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Rudi Hermawan',
        'institution': 'Instansi Rudi',
        'purpose': 'Rapat',
        'no_pass': '05',
        'photo_base64': SAMPLE_PHOTO_BASE64
    })
    assert res1.status_code == 201
    vis1_id = res1.get_json()['data']['id_visitor']

    # 2. Second checkin with same name while first is PENDING -> must be rejected (400)
    res2 = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'rudi hermawan',
        'institution': 'Instansi Rudi',
        'purpose': 'Rapat',
        'no_pass': '06',
        'photo_base64': SAMPLE_PHOTO_BASE64
    })
    assert res2.status_code == 400
    assert 'antrean verifikasi' in res2.get_json()['message'].lower()

    # 3. Approve first checkin -> visitor becomes active inside building
    approve_res = client.post(f'/api/v1/visitors/{vis1_id}/approve', headers=auth_headers)
    assert approve_res.status_code == 200

    # 4. Attempt checkin while still active inside building -> must be rejected (400)
    res3 = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Rudi HERMAWAN',
        'institution': 'Instansi Rudi',
        'purpose': 'Rapat',
        'no_pass': '06',
        'photo_base64': SAMPLE_PHOTO_BASE64
    })
    assert res3.status_code == 400
    assert 'masih tercatat aktif' in res3.get_json()['message'].lower()


def test_startup_repairs_pass_marked_available_while_held(client):
    from backend.app.models.entities import Visitor
    from backend.app.services.seed_service import repair_held_pass_status

    db = get_db_session()
    try:
        pass_01 = db.query(Pass).filter(Pass.no_pass == '01').first()
        pass_02 = db.query(Pass).filter(Pass.no_pass == '02').first()
        pass_01.status = 'AVAILABLE'
        pass_02.status = 'AVAILABLE'
        db.add(Visitor(id_pass=pass_01.id_pass, fullname='Tamu Menunggu', status='PENDING', capture_id='a.jpg'))
        db.add(Visitor(id_pass=pass_02.id_pass, fullname='Tamu Di Dalam', status='APPROVED', capture_id='b.jpg'))
        db.commit()

        assert repair_held_pass_status(db) == 2
        db.commit()
        assert db.query(Pass).filter(Pass.no_pass == '01').first().status == 'PENDING'
        assert db.query(Pass).filter(Pass.no_pass == '02').first().status == 'IN_USE'
        # Dijalankan ulang tidak mengubah apa pun.
        assert repair_held_pass_status(db) == 0
    finally:
        db.close()


def test_checkin_requires_institution_and_purpose(client):
    # Missing institution -> 422
    res_no_inst = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Tamu Tanpa Instansi',
        'purpose': 'Konsultasi',
        'no_pass': '01',
        'photo_base64': SAMPLE_PHOTO_BASE64
    })
    assert res_no_inst.status_code == 422

    # Whitespace-only purpose -> 422
    res_blank_purpose = client.post('/api/v1/visitors/checkin', json={
        'fullname': 'Tamu Tanpa Keperluan',
        'institution': 'PT Uji',
        'purpose': '   ',
        'no_pass': '01',
        'photo_base64': SAMPLE_PHOTO_BASE64
    })
    assert res_blank_purpose.status_code == 422


def test_top_institutions_ignore_case_and_spacing(client):
    from backend.app.models.entities import Visitor
    from backend.app.repositories.visitor_repository import VisitorRepository

    db = get_db_session()
    try:
        pass_01 = db.query(Pass).filter(Pass.no_pass == '01').first()
        for name in ['SMKN 13 BANDUNG', 'SMKn 13 Bandung', 'SMKN 13 Bandung', 'smkn13bandung', 'PT Lain']:
            db.add(Visitor(id_pass=pass_01.id_pass, fullname='Tamu', institution=name, status='APPROVED', capture_id='x.jpg'))
        db.commit()
        top = VisitorRepository(db).get_top_institutions()
    finally:
        db.close()

    smkn = [t for t in top if t['name'].replace(' ', '').lower() == 'smkn13bandung']
    assert len(smkn) == 1
    assert smkn[0]['count'] >= 4
