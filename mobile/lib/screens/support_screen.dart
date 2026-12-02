import 'package:flutter/material.dart';

import '../format.dart';
import '../state/session.dart';
import '../theme.dart';
import 'common.dart';

const _base = '/api/support/tickets';

String _statusLabel(String s) => switch (s) { 'OPEN' => 'Cavab gözləyir', 'ANSWERED' => 'Cavablanıb', _ => 'Bağlanıb' };
Color _statusColor(String s) => switch (s) { 'OPEN' => Colors.orange, 'ANSWERED' => Colors.green, _ => Colors.grey };

/// "Kömək": the store writes to the HesabPro team and reads the answers (same tickets as on the web).
class SupportScreen extends StatefulWidget {
  const SupportScreen({super.key, required this.session});

  final Session session;

  @override
  State<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends State<SupportScreen> {
  List<Map<String, dynamic>>? _items;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final list = ((await widget.session.api.get(_base)) as List).cast<Map<String, dynamic>>();
      if (mounted) setState(() { _items = list; _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    }
  }

  Future<void> _openThread(String id) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => _ThreadScreen(session: widget.session, id: id)));
    _load();
  }

  Future<void> _new() async {
    final id = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      builder: (_) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: _NewTicketSheet(session: widget.session),
      ),
    );
    if (id != null) _openThread(id);
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    return Scaffold(
      appBar: AppBar(title: const Text('Kömək və dəstək')),
      floatingActionButton: FloatingActionButton.extended(onPressed: _new, icon: const Icon(Icons.add), label: const Text('Yeni müraciət')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 96), children: [
          if (_error != null) ErrorBanner(_error!),
          if (items == null && _error == null) const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator())),
          if (items != null && items.isEmpty)
            const Padding(
              padding: EdgeInsets.all(32),
              child: Text('Hələ müraciət yoxdur. Proqramla bağlı sualınız varsa, “Yeni müraciət” ilə yazın — HesabPro komandası burada cavab verəcək.',
                  textAlign: TextAlign.center),
            ),
          for (final t in items ?? const <Map<String, dynamic>>[])
            Card(
              child: ListTile(
                title: Text('${t['subject']}', style: const TextStyle(fontWeight: FontWeight.w600, color: navy)),
                subtitle: Text('${t['lastFromAdmin'] == true ? 'Dəstək: ' : ''}${t['lastMessage'] ?? ''}',
                    maxLines: 2, overflow: TextOverflow.ellipsis),
                trailing: Chip(
                  label: Text(_statusLabel('${t['status']}'), style: const TextStyle(fontSize: 12)),
                  backgroundColor: _statusColor('${t['status']}').withValues(alpha: 0.15),
                  side: BorderSide.none,
                ),
                onTap: () => _openThread('${t['id']}'),
              ),
            ),
        ]),
      ),
    );
  }
}

class _NewTicketSheet extends StatefulWidget {
  const _NewTicketSheet({required this.session});

  final Session session;

  @override
  State<_NewTicketSheet> createState() => _NewTicketSheetState();
}

class _NewTicketSheetState extends State<_NewTicketSheet> {
  final _subject = TextEditingController();
  final _body = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _subject.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_subject.text.trim().isEmpty || _body.text.trim().isEmpty) {
      setState(() => _error = 'Mövzunu və mətni yazın');
      return;
    }
    setState(() { _busy = true; _error = null; });
    try {
      final res = await widget.session.api.post(_base, {'subject': _subject.text.trim(), 'body': _body.text.trim()}) as Map<String, dynamic>;
      if (mounted) Navigator.of(context).pop('${(res['ticket'] as Map)['id']}');
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(16, 20, 16, 24), children: [
      const Text('Yeni müraciət', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: navy)),
      const SizedBox(height: 16),
      if (_error != null) ErrorBanner(_error!),
      TextField(controller: _subject, maxLength: 150, decoration: const InputDecoration(labelText: 'Mövzu', hintText: 'məs. Çek printeri çap etmir')),
      const SizedBox(height: 8),
      TextField(controller: _body, maxLines: 5, maxLength: 4000, decoration: const InputDecoration(labelText: 'Ətraflı yazın')),
      const SizedBox(height: 12),
      FilledButton(onPressed: _busy ? null : _send, child: const Text('Göndər')),
    ]);
  }
}

class _ThreadScreen extends StatefulWidget {
  const _ThreadScreen({required this.session, required this.id});

  final Session session;
  final String id;

  @override
  State<_ThreadScreen> createState() => _ThreadScreenState();
}

class _ThreadScreenState extends State<_ThreadScreen> {
  Map<String, dynamic>? _data;
  String? _error;
  final _reply = TextEditingController();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _run(() => widget.session.api.get('$_base/${widget.id}'));
  }

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  Future<void> _run(Future<dynamic> Function() call) async {
    setState(() { _busy = true; _error = null; });
    try {
      final res = await call() as Map<String, dynamic>;
      if (mounted) setState(() => _data = res);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() async {
    final text = _reply.text.trim();
    if (text.isEmpty) return;
    await _run(() => widget.session.api.post('$_base/${widget.id}/messages', {'body': text}));
    if (_error == null) _reply.clear();
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    final ticket = d?['ticket'] as Map<String, dynamic>?;
    final messages = ((d?['messages'] as List?) ?? const []).cast<Map<String, dynamic>>();
    return Scaffold(
      appBar: AppBar(
        title: Text(ticket == null ? 'Müraciət' : '${ticket['subject']}'),
        actions: [
          if (ticket != null && ticket['status'] != 'CLOSED')
            TextButton(
              onPressed: _busy ? null : () => _run(() => widget.session.api.post('$_base/${widget.id}/close')),
              child: const Text('Bağla'),
            ),
        ],
      ),
      body: Column(children: [
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: ErrorBanner(_error!)),
        Expanded(
          child: d == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(padding: const EdgeInsets.all(12), children: [
                  for (final m in messages)
                    Align(
                      alignment: m['fromAdmin'] == true ? Alignment.centerLeft : Alignment.centerRight,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.8),
                        decoration: BoxDecoration(
                          color: m['fromAdmin'] == true ? Colors.grey.shade200 : navy,
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${m['authorName']} · ${formatDateTime(DateTime.parse('${m['createdAt']}'))}',
                              style: TextStyle(fontSize: 11, color: m['fromAdmin'] == true ? Colors.black54 : Colors.white70)),
                          const SizedBox(height: 4),
                          Text('${m['body']}', style: TextStyle(color: m['fromAdmin'] == true ? Colors.black87 : Colors.white)),
                        ]),
                      ),
                    ),
                ]),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 8, 8),
            child: Row(children: [
              Expanded(
                child: TextField(
                  controller: _reply,
                  minLines: 1,
                  maxLines: 4,
                  maxLength: 4000,
                  decoration: InputDecoration(
                    hintText: ticket?['status'] == 'CLOSED' ? 'Yazsanız, müraciət yenidən açılacaq' : 'Cavabınızı yazın…',
                    counterText: '',
                  ),
                ),
              ),
              IconButton(onPressed: _busy ? null : _send, icon: const Icon(Icons.send), color: navy),
            ]),
          ),
        ),
      ]),
    );
  }
}
