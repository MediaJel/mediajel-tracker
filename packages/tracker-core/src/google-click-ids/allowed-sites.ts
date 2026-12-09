/**
 * Temporary rollout list: click-ID persistence runs only on these sites and their subdomains while it is proven out.
 *
 * It lists, for each client, its Google Ads landing domains and the store domains its MediaJel tag runs on. The clients
 * are those whose Google Ads accounts had ad clicks in the 90 days to 2026-10-25, and since 2026-12-03 every current
 * client on account management's paid search, display and SEO lists (churned clients left out). Platforms that many
 * companies share (dutchie.com, dispenseapp.com, …) are never listed; a menu one of them embeds in a listed page runs
 * it anyway (see gate.ts). A tag on any other site opts in with clickIds=true.
 *
 * To turn it on for every site, delete this list and its check in gate.ts.
 */
import { withinDomain } from "./domain";

export const ALLOWED_SITES: string[] = [
  // Asheville
  "avldispensary.com",
  "buyashevilledispensary.com",
  // Banyan Tree Fresno
  "banyantreefresno.com",
  // Benton Franklin Health District
  "bfhd.wa.gov",
  // Blimburn Seeds
  "blimburnseeds.com",
  // Bloom
  "bloommarijuana.com",
  // Cake (She Hits Different)
  "cakehitsdifferent.com",
  // Cannabis Chamber of Commerce
  "thecannabischamber.com",
  // Casino Pauma
  "casinopauma.com",
  // Catalyst
  "catalyst-cannabis.com",
  "visitcatalyst.com",
  // City Leaves
  "cityleaves.com",
  // CMed
  "medicalcards.net",
  // Curaleaf
  "curaleaf.com",
  // Curio Wellness (Far & Dotter)
  "shopfardotter.com",
  "shopfardottermd.com",
  "curiogreenlight.com",
  "findcuriomissouri.com",
  "fardotter.com",
  "greenlightdispensary.com",
  // Daylite
  "daylitenj.com",
  "daylitecannabis.com",
  // de Boulle
  "deboulle.com",
  // Dr. Greenthumb's: its Google Ads account is named after drgreenthumbs.com, a parked domain. The store and its tag
  // are on doctorgreenthumbs.com; its ads land on shopdrgrtnow.com and getdgtlmsnow.com (La Mesa).
  "doctorgreenthumbs.com",
  "shopdrgrtnow.com",
  "getdgtlmsnow.com",
  // Eaze / Green Dragon
  "eaze.com",
  "greendragon.com",
  "greendragonfl.com",
  // Embarc (embarc.com is another company)
  "goembarc.com",
  // Epic Remedy
  "theepicremedy.com",
  // Exclusive
  "exclusivemi.com",
  "ebrands-mi.com",
  // Feel Karaoke
  "feelkaraoke.com",
  // Fishkill
  "fishkillstore.com",
  // Five CBD (not Five Star Bath Solutions)
  "enjoyfive.com",
  // Forecast Grade
  "getforecastgrade.com",
  // Garden Remedies
  "gardenremedies.com",
  // Green Dot Labs
  "greendotlabs.com",
  // Jardin
  "jardinlasvegas.com",
  // KAMU Karaoke
  "kamukaraoke.com",
  // Kansas City Cannabis
  "kccannabis.com",
  // Kapha
  "kaphacannabis.com",
  // Key Cannabis (Elevate Key)
  "discoverkeyproducts.com",
  "keycannabis.com",
  // Liberty
  "libertycannabis.com",
  "libertycannabisohio.com",
  // Lovewell Farms
  "lovewellfarms.com",
  // Mankind
  "trymankindtoday.com",
  // Mendoza for Congress
  "joannamendoza.com",
  // Mission
  "exploremissiondisp.com",
  "missiondispensaries.com",
  "thejointdispo.com",
  // New Frontier Data (NXTeck)
  "newfrontierdata.com",
  "nxteck.com",
  // Nile
  "nile-cannabis.com",
  "shop-nile.com",
  // OnSpot Data
  "onspotdata.com",
  // Premiere Provisions
  "premiereprovisionsbr.com",
  // PropJuice
  "propjuice.ai",
  // RIPT
  "riptdispensary.com",
  // Seed of Life (its SEO; its paid search has churned)
  "seedoflifelabs.com",
  // Shangri-La
  "visitshangrila.com",
  "shangriladispensaries.com",
  "shop-shangrila.com",
  "shopshangrila.com",
  // Sol Flower
  "livewithsol.com",
  // Solace
  "solacemeds.com",
  // Sparc
  "sparc.co",
  // Sunnyside
  "sunnyside.shop",
  "sunnyside-il.com",
  "sunnyside-pa.com",
  "sunnyside-fl.com",
  "sunnyside-oh.com",
  // Sweetspot
  "findsweetspotfarms.com",
  "sweetspotfarms.com",
  // Terrabis
  "discoverterrabis.com",
  "discoverterrabismundelein.com",
  "terrabis.co",
  // The Landing
  "thelandinginohio.com",
  "thelandinginwv.com",
  "thelandingdispensaries.com",
  "thelandingwv.com",
  // The Light Factory
  "thelightfactory.net",
  // Theraleaf
  "theraleaf.com",
  // Union Chill (New Jersey, New York)
  "unionchillco.com",
  "visitunionchillcorning.com",
  "unionchillny.com",
  // Unity Rd.
  "unity-rd.com",
  // Urb (Fly DNG)
  "findurbproducts.com",
  "urbofficial.com",
  "firstclassurb.com",
  // Valley Greens
  "valleygreensny.com",
  "valleygreenstoday.com",
  // Velvet
  "velvetcannabis.com",
  // Verb is Herb
  "theverbisherb.com",
  // Vitality Centers NW
  "vitalitycentersnw.com",
  // Whitman County Public Health
  "whitmancountypublichealth.org",
  // ZebraCBD
  "zebracbd.com",
  "zebracalm.com",
];

/** True for a listed site or any subdomain of one; `sites` replaces the built-in list (tests). */
export const onAllowedSite = (hostname: string, sites: string[] = ALLOWED_SITES): boolean => {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return !!host && sites.some((site) => withinDomain(host, site));
};
