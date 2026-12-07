# Karar: Temir artık "AI ajanları için harcama limiti ve imzalı makbuz"

_6 Aralık 2026. Bu belge yeniden tasarımın neden yapıldığını ve neyin bilerek dışarıda bırakıldığını anlatır._

## Tek cümle

Temir, AI ajanları ile para ödedikleri API'ler (LLM'ler, MCP sunucuları, ücretli HTTP API'leri) arasına giren ince bir katmandır: her ajana sert bir bütçe koyar, bütçeyi aşacak çağrıyı sağlayıcıya ulaşmadan durdurur, sağlayıcı düşerse yedeğe geçer ve her çağrı için herkesin bağımsız doğrulayabileceği imzalı bir makbuz üretir.

## Kime, hangi iş için

- **Alıcı:** Ajanları üretimde çalıştıran 5–200 kişilik ürün ekiplerinde platform ya da AI mühendisi. Faturayı gören ve "bu ajan dün gece neden 300 dolar yaktı" sorusuna cevap vermek zorunda kalan kişi.
- **Yapılacak iş:** "Bu ajan bugün en fazla X dolar harcasın, sadece şu araçları çağırabilsin ve yaptığı her şeyi müşteriye ya da denetçiye kanıtlayabileyim."
- **Gelir:** Kullanım bazlı. Ayda ilk 10.000 makbuz ücretsiz, sonrası 1.000 makbuz için 0,50 $. Kendi Cloudflare hesabında barındırmak ücretsiz (MIT). Fiyat bir hipotez; aşağıdaki müşteri görüşmelerinde doğrulanacak.

## Neden bu yön

1. **each::labs'tan alınan ders model kataloğu değil, odak.** each::labs tek alıcıya (üretken medya kullanan geliştirici) tek iş satarak ve kullanım bazlı ücretlendirerek büyüdü ([TNW](https://thenextweb.com/news/each-labs-seed-funding-ebrd-revo), [Dealroom](https://dealroom.co/news/173962-each-labs-raises-7m-seed-claims-20m-run-rate-in-generative-media/)). Onların model kataloğunu kopyalamak sermaye ve sağlayıcı anlaşması gerektiren bir yarış; biz o yarışa girmiyoruz. Aldığımız şey yapı: tek alıcı, tek iş, kullanım bazlı gelir.
2. **Genel amaçlı AI gateway pazarı büyük oyunculara geçti.** Palo Alto Networks Portkey'i satın aldı ve gateway'i ajan güvenliğinin kontrol düzlemi olarak konumluyor ([duyuru](https://www.paloaltonetworks.com/company/press/2026/palo-alto-networks-to-acquire-portkey-to-secure-the-rise-of-ai-agents), [tamamlanma](https://www.paloaltonetworks.com/company/press/2026/palo-alto-networks-completes-acquisition-of-portkey-to-secure-ai-agents)). Küçük bir ekip için yönlendirme, önbellek, model kataloğu üzerinden yarışmak anlamsız.
3. **Boşluk: bütçe ile doğrulanabilir kanıt aynı yerde değil.**
   - SatGate MCP araç çağrılarına bütçe koyuyor, ama üçüncü kişinin doğrulayabileceği makbuz üretmiyor ([yazı](https://dev.to/mattdeangit/how-we-built-budget-enforcement-for-mcp-tool-calls-2h9l), [kayıt](https://mcpservers.org/servers/satgate-io/satgate)).
   - protect-mcp / ScopeBlind imzalı makbuz üretiyor, bütçe tutmuyor ([PyPI](https://pypi.org/project/protect-mcp/)).
   - IETF'te makbuz formatı için birkaç taslak var ([Acta signed receipts](https://datatracker.ietf.org/doc/draft-farley-acta-signed-receipts/), [Agent Action Receipts](https://www.ietf.org/archive/id/draft-sahu-agent-action-receipts-00.html), [AI Attestation Receipts](https://datatracker.ietf.org/doc/html/draft-chueayen-attestation-receipts-05)); format oluşuyor ama bunu bütçeyle birleştiren, LLM + MCP + HTTP'yi tek yerden yöneten bir ürün yok.
     Temir bu ikisini birleştiriyor. Makbuz formatımız JCS + Ed25519 ve bu taslaklarla aynı yönde; uyumluluk iddiası yok.
4. **Makbuz dağıtım kanalıdır.** Her yanıtta `temir-receipt-url` başlığı ve her makbuzun herkese açık bir doğrulama sayfası var. Ajanın sahibi bu linki müşterisine ya da denetçisine gönderdiğinde Temir'i o kişiye de göstermiş olur. Doğrulayıcı açık kaynak; güven "bize inanın" değil, "kendiniz kontrol edin".

## Ne değişti

| Eski (commit 3832329)                                                                                                    | Yeni                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Çok yüzeyli "helper" pazaryeri, gelir paylaşımı, Slack/Notion/embed, çoklu host, n8n entegrasyonu, Temir AI orkestratörü | Tek iş: ajan bütçesi, araç izinleri, failover, imzalı makbuz                                                                                                                                                                                   |
| NestJS API, Next.js konsol, Temporal worker, host agent, Postgres, Redis, MinIO, Kong, K3s/Helm                          | Bir Cloudflare Worker + çalışma alanı başına bir Durable Object (SQLite) + statik panel                                                                                                                                                        |
| Sabit altyapı maliyeti (sunucular, küme)                                                                                 | Ücretsiz planda başlar; üretim için Workers ücretli planı ayda 5 $ + kullanım ([Workers](https://developers.cloudflare.com/workers/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)) |
| Eski, kalabalık arayüz                                                                                                   | Sıfırdan tasarlanmış panel, tarayıcıda çalışan canlı demo, herkese açık doğrulayıcı ve makbuz sayfaları                                                                                                                                        |

Eski kod git geçmişinde duruyor (`3832329`); geri getirmek gerekirse oradan alınabilir.

### Bilerek kapsam dışı

Pazaryeri ve gelir paylaşımı, Slack/Notion/embed yüzeyleri, çoklu host, orkestratör, prompt saklama, n8n. Hepsi ayrı birer şirket; ilk 10 ücretli müşteriden önce hiçbiri gerekmiyor. (Model kataloğu 7 Aralık'ta kapsama alındı, aşağıya bakın.)

## Ek karar (7 Aralık 2026): Temir modelleri

Temir artık model erişimini de kendisi satıyor: 15 metin, görsel ve video modeli tek Temir anahtarıyla, önceden yüklenen krediden, sağlayıcının liste fiyatı + %20 ile. Ajan bütçesi, model listesi ve imzalı makbuz bu çağrılarda da aynen geçerli. Gerekçe: rakip toplayıcılar (ör. each::labs) tek anahtar ve tek fatura sunuyor ama makbuz ve sert bütçe sunmuyor; ikisini bir arada sunmak, kendi sağlayıcı hesabı olmayan küçük ekipleri de müşteri yapıyor.

- Model çalıştırmıyoruz: metin OpenRouter'dan, görsel ve video fal'dan çağrı başına alınıyor. Sabit maliyet yok; kullanıcının önceden ödediği krediyle alınıyor.
- Ödeme: Dodo Payments (satıcı kaydı onlarda, Türkiye'den bireysel hesap ve ödeme alınabiliyor, aylık ücret yok). Lemon Squeezy yeni kayıt almıyor, Paddle yapay zekâ görsel üretimini kabul etmiyor. Başkasının Stripe hesabı kullanılmıyor: hesap sahibi yasal satıcı olur, vergi ve itiraz sorumluluğu ondadır, hesap kapanırsa para orada kalır.
- Açık risk: OpenRouter ve fal'ın kullanım şartları API erişimini yeniden satmayı yasaklıyor. Modeller, ikisinden yazılı izin gelene kadar kapalı ("Soon") kalıyor. Kod sağlayıcıya bağlı değil; izin gelmezse başka bir sağlayıcı aynı katalogun arkasına konabilir.
- Ayrıntı: [models.md](models.md), maliyet ve marj: [costs.md](costs.md).

## Maliyet

Ayrıntılı model, örnek faturalar ve ölçek sınırları: [costs.md](costs.md). Kısaca:

- **Sabit altyapı maliyeti yok.** Sunucu, veritabanı kümesi, kuyruk veya Temporal yok. Tek Worker, çalışma alanı başına bir Durable Object ve statik panel. Kimse kullanmazken fatura 0 $.
- **Ücretsiz plan günde yaklaşık 30.000 çağrı taşır** (ayda ~900.000). Sınırlayıcı olan günlük 100.000 satır yazma hakkı; her çağrı artık 3 satır yazıyor (makbuz, kimlik indeksi, saatlik özet). Önceki sürüm 6 satır yazıyordu.
- **Ücretli plan ayda 5 $.** Bunun üstünde milyon çağrı başına yaklaşık 4 $ ve depolama. Ayda 10 milyon çağrıda fatura 16–52 $, 100 milyonda 410–810 $. Planlanan fiyatla (1.000 makbuz başına 0,50 $) bu gelirin %2'sinin altında.
- **Tanıtım trafiği bedava.** Açılış sayfası, demo ve doğrulayıcı statik dosya ve tarayıcıda çalışıyor; Cloudflare statik dosya isteklerini her planda ücretsiz ve sınırsız sunuyor.
- **Ücretsiz planda limit aşılırsa fatura çıkmaz, çağrılar 00:00 UTC'ye kadar durur.** Bu yüzden ilk ücretli müşteriden önce ücretli plana geçilmeli.

Bu tur maliyeti düşürmek için yapılanlar:

- Günlük harcama tablosu ve ikinci makbuz indeksi kaldırıldı. Bütçeler saatlik özetten okunup bellekte tutuluyor; anahtarın "son kullanım" zamanı her çağrıda değil dakikada en fazla bir kez yazılıyor.
- Var olmayan bir çalışma alanına gelen istek artık depolama açmıyor; Durable Object tablo olup olmadığına bakıp yazmadan 401/404 dönüyor.
- Kayıt (IP başına dakikada 5) ve çalışma alanı başına trafik (10 saniyede 2.000 istek) Workers rate limiting ile sınırlı; taşkın depolamaya ulaşmadan geri çevriliyor.
- Panelin canlı akış bağlantısındaki ping'leri Cloudflare uyandırmadan yanıtlıyor; açık duran panel Durable Object süresi harcamıyor.

Performans ve ölçek: her müşteri kendi Durable Object'inde, yani müşteri eklemek ortak bir veritabanına yük eklemiyor; yatayda sınırsız büyüyor. Tek bir çalışma alanı saniyede birkaç yüz çağrı kaldırır; daha fazlası gereken müşteri olursa çalışma alanı ajan bazında bölünür. Temir her çağrıya iki kısa gidiş-dönüş ekler; model çağrıları saniyeler sürdüğü için payı küçük.

## Bilinen sınırlar

- İstemci bir akışı ortasında keserse Worker akışı kapatamayabilir ve o çağrı için makbuz yazılmaz; ayrılan bütçe 15 dakika sonra serbest kalır.
- Bütçeyi aşan çağrı, son çağrının çıktısı kadar taşabilir. Çağrı başı tavan (max_tokens'a göre) bunu sınırlar.
- Hız sınırları Cloudflare lokasyonu başına sayılır, dünya çapında tek bir sınır değildir. Küresel sınır için ücretsiz plandaki tek WAF kuralı kayıt uç noktasına konabilir.
- Yayında geliştirme imzalama anahtarı kullanılmamalı: `pnpm keys` ile üretip secret olarak koymak gerekiyor.

## Sonraki 8 hafta

| Hafta | Hedef                                                          | Ölçüt                                                                     |
| ----- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1     | Kendi Cloudflare hesabına kurulum, gerçek anahtarlar, alan adı | Demo ve doğrulayıcı herkese açık                                          |
| 1–3   | Ajan çalıştıran 10 ekiple 30 dakikalık görüşme                 | "Geçen ay bir ajan beklenmedik harcama yaptı mı?" sorusuna en az 5 "evet" |
| 2–4   | Bu 10 ekipten 3'ü gerçek trafikle kullanıyor                   | Haftada 1.000+ makbuz                                                     |
| 3–5   | npm'e `temir-receipt` yayını, MCP dizinlerine kayıt            | Doğrulayıcıya dışarıdan gelen ziyaret                                     |
| 5–8   | Barındırılan sürüm için ödeme                                  | İlk 3 ücretli müşteri; 8. haftada 10 hedefi için gidişat                  |

8. haftada 3 ücretli müşteri yoksa yön tekrar konuşulur: ya alıcı yanlış (örneğin denetim/uyum ekipleri daha iyi alıcı olabilir) ya da iş yanlış.

## Senden beklenenler

- ~~Repoyu açık kaynak yapmak~~, ~~temir.ai'yi Cloudflare'e almak~~, ~~`temir-receipt`'i npm'e yayımlamak~~: 7 Aralık'ta yapıldı.
- Dodo Payments hesabını ve kimlik doğrulamasını tamamlamak; sonra API anahtarı ve webhook sırrını Cloudflare'e secret olarak eklemek ([deploy.md](deploy.md), 5. adım).
- OpenRouter ve fal'dan yeniden satış için yazılı izin. İzin gelince iki sağlayıcıya birer anahtar ve başlangıç bakiyesi.
