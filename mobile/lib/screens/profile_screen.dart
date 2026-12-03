import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../api/api_client.dart';
import '../models/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../phone.dart';
import 'app_lock_settings.dart';
import 'common.dart';

/// Downloaded profile pictures by version, so every [UserAvatar] shares one download.
final Map<int, Future<Uint8List?>> _avatarCache = {};

/// The signed-in user's profile picture, or their initial.
class UserAvatar extends StatelessWidget {
  const UserAvatar({super.key, required this.session, required this.name, required this.version, this.radius = 22});

  final Session session;
  final String name;
  final int? version;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final initial = Text(
      name.isEmpty ? '?' : name.characters.first.toUpperCase(),
      style: TextStyle(color: navy, fontWeight: FontWeight.w700, fontSize: radius * 0.8),
    );
    final v = version;
    if (v == null) return CircleAvatar(radius: radius, backgroundColor: gold, child: initial);
    final future = _avatarCache.putIfAbsent(
      v,
      () => session.api
          .getBytes('/api/profile/avatar')
          .then<Uint8List?>((b) => Uint8List.fromList(b))
          .catchError((Object _) => null),
    );
    return FutureBuilder<Uint8List?>(
      future: future,
      builder: (context, snap) => snap.data == null
          ? CircleAvatar(radius: radius, backgroundColor: gold, child: initial)
          : CircleAvatar(radius: radius, backgroundImage: MemoryImage(snap.data!)),
    );
  }
}

/// "Parametrlər": profile picture, personal data, store data (owner) and password — for every role.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, required this.session});

  final Session session;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  Profile? _profile;
  String? _error;
  bool _busy = false;

  final _fullName = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _emailPassword = TextEditingController();
  final _storeName = TextEditingController();
  final _storePhone = TextEditingController();
  final _storeAddress = TextEditingController();
  final _bonusPct = TextEditingController();
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _repeat = TextEditingController();
  final _pin = TextEditingController();
  final _pinPassword = TextEditingController();
  bool? _hasPin; // null: this user does not approve returns
  Map<String, dynamic>? _deletion; // "Hesabı sil" request status; null until loaded (or for the platform admin)

  ApiClient get _api => widget.session.api;

  @override
  void initState() {
    super.initState();
    _load();
    _email.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    for (final c in [_fullName, _phone, _email, _emailPassword, _storeName, _storePhone, _storeAddress, _bonusPct, _current, _next, _repeat, _pin, _pinPassword]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final p = Profile.fromJson(await _api.get('/api/profile') as Map<String, dynamic>);
      _fill(p);
      if (p.isOwner) {
        final b = await _api.get('/api/settings/bonus') as Map<String, dynamic>;
        if (mounted) _bonusPct.text = '${b['bonusPercent']}';
      }
    } catch (e) {
      setState(() => _error = errorMessage(e));
      return;
    }
    if (!(_profile?.isSuperAdmin ?? false)) {
      try {
        final d = await _api.get('/api/profile/deletion-request') as Map<String, dynamic>;
        if (mounted) setState(() => _deletion = d);
      } catch (_) {
        // an older server: the section stays hidden
      }
    }
    final me = widget.session.me;
    if (me != null && me.can('RETURN_APPROVE') && !(_profile?.isSuperAdmin ?? false)) {
      try {
        final p = await _api.get('/api/return-approval') as Map<String, dynamic>;
        if (mounted) setState(() => _hasPin = p['hasPin'] == true);
      } catch (_) {
        // no subscription etc.: the PIN section simply stays hidden
      }
    }
  }

  Future<void> _savePin() async {
    if (!RegExp(r'^\d{4,6}$').hasMatch(_pin.text)) {
      showError(context, const ApiException(0, 'INVALID_PIN', 'PIN 4–6 rəqəmdən ibarət olmalıdır'));
      return;
    }
    await _run(() async {
      final p = await _api.put('/api/return-approval/pin', {'pin': _pin.text, 'currentPassword': _pinPassword.text})
          as Map<String, dynamic>;
      _pin.clear();
      _pinPassword.clear();
      setState(() => _hasPin = p['hasPin'] == true);
    }, 'Təsdiq PIN-i yadda saxlanıldı');
  }

  void _fill(Profile p) {
    setState(() {
      _profile = p;
      _error = null;
      _fullName.text = p.fullName;
      _phone.text = phoneLocalText(p.phone);
      _email.text = p.email;
      _emailPassword.clear();
      _storeName.text = p.storeName ?? '';
      _storePhone.text = phoneLocalText(p.storePhone);
      _storeAddress.text = p.storeAddress ?? '';
    });
  }

  Future<void> _run(Future<void> Function() action, String success) async {
    setState(() => _busy = true);
    try {
      await action();
      await widget.session.refresh();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(success)));
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  bool get _emailChanged => _profile != null && _email.text.trim().toLowerCase() != _profile!.email;

  Future<void> _pickAvatar(ImageSource source) async {
    final picked = await ImagePicker().pickImage(source: source, maxWidth: 1024, maxHeight: 1024, imageQuality: 90);
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (bytes.length > 3 * 1024 * 1024) {
      if (mounted) showError(context, const ApiException(0, 'FILE_TOO_LARGE', 'Şəklin ölçüsü 3 MB-dan çox ola bilməz'));
      return;
    }
    final isPng = bytes.length > 3 && bytes[0] == 0x89 && bytes[1] == 0x50;
    await _run(() async {
      _fill(Profile.fromJson(await _api.upload('/api/profile/avatar', 'file', bytes,
          isPng ? 'avatar.png' : 'avatar.jpg', isPng ? 'image/png' : 'image/jpeg') as Map<String, dynamic>));
    }, 'Profil şəkli yeniləndi');
  }

  void _avatarMenu() {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(
            leading: const Icon(Icons.photo_library_outlined),
            title: const Text('Qalereyadan seç'),
            onTap: () {
              Navigator.pop(ctx);
              _pickAvatar(ImageSource.gallery);
            },
          ),
          ListTile(
            leading: const Icon(Icons.photo_camera_outlined),
            title: const Text('Kamera ilə çək'),
            onTap: () {
              Navigator.pop(ctx);
              _pickAvatar(ImageSource.camera);
            },
          ),
          if (_profile?.hasAvatar ?? false)
            ListTile(
              leading: const Icon(Icons.delete_outline, color: Colors.red),
              title: const Text('Şəkli sil', style: TextStyle(color: Colors.red)),
              onTap: () {
                Navigator.pop(ctx);
                _run(() async => _fill(Profile.fromJson(await _api.delete('/api/profile/avatar') as Map<String, dynamic>)),
                    'Profil şəkli silindi');
              },
            ),
        ]),
      ),
    );
  }

  Future<void> _savePersonal() => _run(() async {
        final body = <String, dynamic>{
          'fullName': _fullName.text.trim(),
          'phone': storedPhone(_phone.text),
          if (_emailChanged) 'email': _email.text.trim(),
          if (_emailChanged) 'currentPassword': _emailPassword.text,
        };
        _fill(Profile.fromJson(await _api.put('/api/profile', body) as Map<String, dynamic>));
      }, 'Şəxsi məlumatlar yadda saxlanıldı');

  Future<void> _saveStore() => _run(() async {
        _fill(Profile.fromJson(await _api.put('/api/profile/store', {
          'name': _storeName.text.trim(),
          'phone': storedPhone(_storePhone.text),
          'address': _storeAddress.text.trim().isEmpty ? null : _storeAddress.text.trim(),
        }) as Map<String, dynamic>));
      }, 'Mağaza məlumatları yadda saxlanıldı');

  Future<void> _saveBonus() => _run(() async {
        final r = await _api.put('/api/settings/bonus', {'bonusPercent': double.tryParse(_bonusPct.text.trim().replaceAll(',', '.')) ?? 0})
            as Map<String, dynamic>;
        _bonusPct.text = '${r['bonusPercent']}';
      }, 'Bonus faizi yadda saxlanıldı');

  Future<void> _changePassword() async {
    final min = (_profile?.isSuperAdmin ?? false) ? 12 : 8;
    if (_next.text.length < min) {
      showError(context, ApiException(0, 'PASSWORD_TOO_SHORT', 'Yeni şifrə ən azı $min simvol olmalıdır'));
      return;
    }
    if (_next.text != _repeat.text) {
      showError(context, const ApiException(0, 'MISMATCH', 'Yeni şifrələr eyni deyil'));
      return;
    }
    await _run(() async {
      final res = await _api.put('/api/profile/password', {'currentPassword': _current.text, 'newPassword': _next.text})
          as Map<String, dynamic>;
      await widget.session.applyAuthResponse(res);
      _current.clear();
      _next.clear();
      _repeat.clear();
    }, 'Şifrə dəyişdirildi. Digər cihazlarda hesabdan çıxış edildi.');
  }

  /// "Hesabı sil": confirmed with the password; the platform admin then deletes the data.
  Future<void> _requestDeletion() async {
    final owner = _profile?.isOwner ?? false;
    final password = TextEditingController();
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hesab silinsin?'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(owner
                ? 'Mağazanız və onun bütün məlumatları (satışlar, borclar, anbar, müştərilər, işçilər) 30 gün ərzində '
                    'həmişəlik silinəcək. Bu geri qaytarıla bilməz. Silinənə qədər istəyi ləğv edə bilərsiniz.'
                : 'İstifadəçi hesabınız 30 gün ərzində silinəcək. Mağazanın məlumatları sahibində qalır.'),
            const SizedBox(height: 14),
            TextField(controller: password, obscureText: true, decoration: const InputDecoration(labelText: 'Hesab şifrəsi')),
            const SizedBox(height: 10),
            TextField(controller: reason, maxLength: 500, decoration: const InputDecoration(labelText: 'Səbəb (istəyə bağlı)')),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('İmtina')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Silinməsini istə'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await _run(() async {
      final d = await _api.post('/api/profile/deletion-request', {
        'currentPassword': password.text,
        if (reason.text.trim().isNotEmpty) 'reason': reason.text.trim(),
      }) as Map<String, dynamic>;
      setState(() => _deletion = d);
    }, 'Silinmə istəyi göndərildi');
    password.dispose();
    reason.dispose();
  }

  Future<void> _cancelDeletion() => _run(() async {
        final d = await _api.post('/api/profile/deletion-request/cancel', <String, dynamic>{}) as Map<String, dynamic>;
        setState(() => _deletion = d);
      }, 'Silinmə istəyi ləğv edildi');

  @override
  Widget build(BuildContext context) {
    final p = _profile;
    return Scaffold(
      appBar: AppBar(title: const Text('Parametrlər')),
      body: p == null
          ? Center(child: _error != null ? ErrorBanner(_error!) : const CircularProgressIndicator())
          : AbsorbPointer(
              absorbing: _busy,
              child: ListView(padding: const EdgeInsets.all(16), children: [
                Center(
                  child: GestureDetector(
                    onTap: _avatarMenu,
                    child: Stack(children: [
                      UserAvatar(session: widget.session, name: p.fullName, version: p.hasAvatar ? p.avatarVersion : null, radius: 52),
                      Positioned(
                        right: 0,
                        bottom: 0,
                        child: CircleAvatar(radius: 16, backgroundColor: navy, child: _busy
                            ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : const Icon(Icons.camera_alt, size: 16, color: Colors.white)),
                      ),
                    ]),
                  ),
                ),
                const SizedBox(height: 8),
                Center(child: Text(p.fullName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: navy))),
                Center(
                  child: Text(p.isSuperAdmin ? 'Platforma administratoru' : p.isOwner ? 'Mağaza sahibi' : 'İşçi',
                      style: TextStyle(color: Colors.grey.shade600)),
                ),
                const SizedBox(height: 20),
                _section('Şəxsi məlumatlar', [
                  TextField(controller: _fullName, decoration: const InputDecoration(labelText: 'Ad, soyad')),
                  const SizedBox(height: 12),
                  TextField(controller: _phone, keyboardType: TextInputType.phone, inputFormatters: azPhoneFormatters, decoration: azPhoneDecoration('Telefon')),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    autocorrect: false,
                    decoration: const InputDecoration(labelText: 'E-poçt (giriş adı)'),
                  ),
                  if (_emailChanged) ...[
                    const SizedBox(height: 12),
                    TextField(
                      controller: _emailPassword,
                      obscureText: true,
                      decoration: const InputDecoration(labelText: 'Cari şifrə (e-poçtu dəyişmək üçün)'),
                    ),
                  ],
                  const SizedBox(height: 12),
                  FilledButton(onPressed: _savePersonal, child: const Text('Yadda saxla')),
                ]),
                if (p.isOwner)
                  _section('Mağaza məlumatları', [
                    TextField(controller: _storeName, decoration: const InputDecoration(labelText: 'Mağazanın adı')),
                    const SizedBox(height: 12),
                    TextField(controller: _storePhone, keyboardType: TextInputType.phone, inputFormatters: azPhoneFormatters, decoration: azPhoneDecoration('Mağazanın telefonu')),
                    const SizedBox(height: 12),
                    TextField(controller: _storeAddress, decoration: const InputDecoration(labelText: 'Ünvan')),
                    const SizedBox(height: 12),
                    FilledButton(onPressed: _saveStore, child: const Text('Yadda saxla')),
                  ]),
                if (p.isOwner)
                  _section('Müştəri bonusu', [
                    Text('Müştəri seçilmiş satışda ödənilən məbləğin bu faizi müştərinin bonusuna yazılır. 0 — bonus yoxdur.',
                        style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _bonusPct,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: const InputDecoration(labelText: 'Bonus faizi', suffixText: '%'),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(onPressed: _saveBonus, child: const Text('Yadda saxla')),
                  ]),
                if (_hasPin != null)
                  _section('Qaytarma təsdiq PIN-i', [
                    Text(
                        _hasPin!
                            ? 'PIN təyin edilib. Satıcı qaytarma edəndə bu PIN ilə təsdiq edirsiniz. Dəyişmək üçün yenisini yazın.'
                            : 'Kassirin qaytarmasını təsdiq etmək üçün özünüzə PIN təyin edin (4–6 rəqəm).',
                        style: TextStyle(color: Colors.grey.shade700)),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _pin,
                      obscureText: true,
                      keyboardType: TextInputType.number,
                      maxLength: 6,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      decoration: const InputDecoration(labelText: 'Yeni PIN', counterText: ''),
                    ),
                    const SizedBox(height: 12),
                    TextField(controller: _pinPassword, obscureText: true, decoration: const InputDecoration(labelText: 'Hesab şifrəsi')),
                    const SizedBox(height: 12),
                    FilledButton(onPressed: _savePin, child: Text(_hasPin! ? 'PIN-i dəyiş' : 'PIN təyin et')),
                  ]),
                _section('Tətbiq kilidi', [const AppLockSettings()]),
                _section('Şifrəni dəyiş', [
                  TextField(controller: _current, obscureText: true, decoration: const InputDecoration(labelText: 'Cari şifrə')),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _next,
                    obscureText: true,
                    decoration: InputDecoration(labelText: 'Yeni şifrə (ən azı ${p.isSuperAdmin ? 12 : 8} simvol)'),
                  ),
                  const SizedBox(height: 12),
                  TextField(controller: _repeat, obscureText: true, decoration: const InputDecoration(labelText: 'Yeni şifrə (təkrar)')),
                  const SizedBox(height: 12),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: gold, foregroundColor: navy),
                    onPressed: _changePassword,
                    child: const Text('Şifrəni dəyiş'),
                  ),
                  const SizedBox(height: 6),
                  Text('Şifrə dəyişəndən sonra digər cihazlarda yenidən daxil olmaq lazım olacaq.',
                      style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
                ]),
                if (_deletion != null)
                  _section('Hesabı sil', [
                    if (_deletion!['pending'] == true) ...[
                      Text(
                          'Silinmə istəyiniz ${_deletionDate()} göndərilib. Hesab 30 gün ərzində silinəcək. '
                          'Fikrinizi dəyişsəniz, istəyi ləğv edin.',
                          style: const TextStyle(color: dangerColor, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 12),
                      OutlinedButton(onPressed: _cancelDeletion, child: const Text('Silinmə istəyini ləğv et')),
                    ] else ...[
                      Text(
                          p.isOwner
                              ? 'Mağazanızı və onun bütün məlumatlarını silmək istəsəniz, buradan istəyin.'
                              : 'İstifadəçi hesabınızı silmək istəsəniz, buradan istəyin.',
                          style: TextStyle(color: Colors.grey.shade700)),
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                            foregroundColor: Colors.red.shade700, side: BorderSide(color: Colors.red.shade200)),
                        onPressed: _requestDeletion,
                        icon: const Icon(Icons.delete_forever_outlined),
                        label: const Text('Hesabı sil'),
                      ),
                    ],
                  ]),
              ]),
            ),
    );
  }

  String _deletionDate() {
    final at = DateTime.tryParse('${_deletion?['requestedAt']}')?.toLocal();
    if (at == null) return '';
    String two(int n) => n.toString().padLeft(2, '0');
    return '${two(at.day)}.${two(at.month)}.${at.year}';
  }

  Widget _section(String title, List<Widget> children) => Card(
        margin: const EdgeInsets.only(bottom: 16),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: navy)),
            const SizedBox(height: 12),
            ...children,
          ]),
        ),
      );
}
