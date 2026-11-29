// Vérificateur d'achat des bons cadeaux, déployé chez Cloudflare (Workers, offre gratuite).
// La page /merci/ l'appelle avec l'identifiant de session Stripe ; il demande à Stripe si la session est payée
// et s'il s'agit bien d'un bon cadeau (articles « bon_cadeau_… »), puis renvoie seulement le montant et le mode.
// Aucun nom ni e-mail n'en sort. Les clés Stripe restreintes (lecture des sessions de paiement) sont des secrets
// Cloudflare : STRIPE_CLE_LIVE et STRIPE_CLE_TEST. Elles ne figurent jamais dans ce fichier.
const ORIGINES = ['https://www.attitud.photo', 'http://127.0.0.1:1314', 'http://localhost:1314'];

export default {
  async fetch(requete, env) {
    const origine = requete.headers.get('Origin');
    const entetes = {
      'Access-Control-Allow-Origin': ORIGINES.includes(origine) ? origine : ORIGINES[0],
      'Access-Control-Allow-Methods': 'GET',
      'Vary': 'Origin',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    };
    const repondre = (corps, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: entetes });

    if (requete.method === 'OPTIONS') return new Response(null, { status: 204, headers: entetes });
    if (requete.method !== 'GET') return repondre({ ok: false, erreur: 'methode' }, 405);

    const session = new URL(requete.url).searchParams.get('session_id') || '';
    const format = /^cs_(live|test)_[A-Za-z0-9]{10,250}$/.exec(session);
    if (!format) return repondre({ ok: false, erreur: 'session' }, 400);
    const cle = format[1] === 'live' ? env.STRIPE_CLE_LIVE : env.STRIPE_CLE_TEST;
    if (!cle) return repondre({ ok: false, erreur: 'configuration' }, 500);

    const reponse = await fetch(`https://api.stripe.com/v1/checkout/sessions/${session}?expand[]=line_items`, {
      headers: { Authorization: `Bearer ${cle}` },
    });
    if (!reponse.ok) return repondre({ ok: false, erreur: 'introuvable' }, 404);
    const donnees = await reponse.json();

    const bonCadeau = (donnees.line_items?.data || []).some((ligne) => String(ligne.price?.product || '').startsWith('bon_cadeau_'));
    if (!bonCadeau) return repondre({ ok: false, erreur: 'article' }, 422);
    if (donnees.status !== 'complete' || donnees.payment_status !== 'paid') return repondre({ ok: false, erreur: 'non_paye' }, 409);

    return repondre({
      ok: true,
      transaction_id: donnees.id,
      value: donnees.amount_total / 100,
      currency: String(donnees.currency).toUpperCase(),
      livemode: donnees.livemode,
    });
  },
};
