# HesabPro Hostinger VPS-də

Məqsəd: API və veb saytı Hostinger VPS-ə (KVM 2, Ubuntu 24.04) köçürmək. Sınaq bitənə qədər
Render (API) və Vercel (veb) olduğu kimi işləməyə davam edir. Baza Neon-da qalır.

Fayllar: `deploy/vps/` (docker-compose, Caddyfile, `.env.example`, `setup.sh`, `deploy.sh`),
`web/Dockerfile`, API üçün kökdəki `Dockerfile`.

```
İnternet ──443──► Caddy (HTTPS, Let's Encrypt)
                   ├── api.hesabpro.cloud  ──► api  (Spring Boot, :8080) ──► Neon
                   └── test.hesabpro.cloud ──► web  (Next.js, :3000)
```

## 1. VPS alınması (hPanel)

- Plan: **KVM 2** (2 vCPU, 8 GB RAM, 100 GB).
- OS: **Plain OS → Ubuntu 24.04** (panel və hazır tətbiq yox).
- Data mərkəzi: Neon `us-east-2`-dədir, ona görə hələlik **ABŞ (Boston)**. Baza sonra VPS-ə
  köçürülsə, yeri Avropaya dəyişmək olar.
- Root parolu sizdə qalır; SSH açarı əlavə edin (aşağıda).

SSH açarı (Windows PowerShell):

```powershell
ssh-keygen -t ed25519 -C hesabpro-vps
```

`C:\Users\<siz>\.ssh\id_ed25519.pub` faylının məzmununu hPanel → VPS → **SSH keys**-ə əlavə edin.

## 2. DNS (hPanel → Domains → hesabpro.cloud → DNS)

İki **A** qeydi əlavə edin (mövcud qeydlərə, Brevo və SPF-ə toxunmayın):

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `api` | VPS IP | 300 |
| A | `test` | VPS IP | 300 |

## 3. Serverin hazırlanması

```bash
ssh root@<VPS_IP>
git clone https://github.com/BTB60/borcdefderi.git /opt/hesabpro
cd /opt/hesabpro/deploy/vps
bash setup.sh          # Docker, firewall (22/80/443), fail2ban, 2 GB swap, Asia/Baku
cp .env.example .env    # sonra Windows-dan: deploy/vps/set-secrets.ps1 (gizli dəyərlər)
```

`.env`-dəki dəyərləri Render-dən köçürün (Render → borcdefderi → Environment):
`DATABASE_PASSWORD`, `JWT_SECRET` (**eyni** olmalıdır, yoxsa hamı sistemdən çıxar),
`MAIL_*`, `SMS_*`.

**Vacib:** Render işlədikcə `SCHEDULING_ENABLED=false` qalır. Hər iki server eyni bazaya baxır;
planlı işlər (xatırlatma SMS-ləri, Telegram hesabatı, abunə yoxlaması) iki serverdə işləsə,
müştərilərə hər mesaj iki dəfə gedər.

## 4. İşə salma

```bash
bash deploy.sh         # git pull + docker compose up -d --build
docker compose logs -f api
```

Yoxlama:

- `https://api.hesabpro.cloud/api/health` → `{"status":"UP"}`
- `https://test.hesabpro.cloud` → giriş, satış, qaytarma, qəbz şəkli yükləmə, şifrə bərpa e-poçtu.

## 5. Keçid (sınaq uğurlu olandan sonra)

1. DNS: `hesabpro.cloud` və `www` A qeydlərini VPS IP-yə yönəldin (Vercel qeydlərini silin).
2. `.env`: `WEB_DOMAIN=hesabpro.cloud`, `APP_WEB_URL=https://hesabpro.cloud`.
   Caddyfile-a `www.hesabpro.cloud { redir https://hesabpro.cloud{uri} }` əlavə edin.
3. Render-də planlı işləri söndürün (`SCHEDULING_ENABLED=false`, Save, rebuild, and deploy),
   VPS-də `SCHEDULING_ENABLED=true` edin, `TELEGRAM_BOT_TOKEN`-i əlavə edin, `bash deploy.sh`.
4. Mobil APK-nı yeni ünvanla yığın: `--dart-define=API_URL=https://api.hesabpro.cloud`.
   Köhnə APK-lar Render-ə müraciət edir, ona görə Render bir müddət də işləməlidir.
5. Bir neçə gün izləyin, sonra Render və Vercel-i bağlayın.

## Qeydlər

- Yükləmələr (`uploads`) Docker volume-da saxlanılır; Hostinger həftəlik backup-ı da onu əhatə edir.
- Yeni versiya: `cd /opt/hesabpro/deploy/vps && bash deploy.sh`.
- Render-dən fərqli olaraq VPS-də SMTP portları bağlı deyil, amma Brevo 2525 olduğu kimi qalır.
