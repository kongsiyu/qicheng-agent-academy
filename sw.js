/* Static assets only. Learning data stays in the browser, outside this cache. */
const CACHE = 'qicheng-static-v46';
const ASSETS = ['./','./index.html','./styles.css','./details.css','./project.css','./workflow.css','./tutor.css','./workshop.css?v=stitch-design-20261204-4','./workshop-content.js?v=stitch-design-20261204-4','./workshop-catalog.js?v=stitch-design-20261204-4','./workshop-core.js?v=stitch-design-20261204-4','./workshop-project.js?v=stitch-design-20261204-4','./workshop-review.js?v=stitch-design-20261204-4','./workshop-preview.js?v=stitch-design-20261204-4','./workshop-assets.js?v=stitch-design-20261204-4','./workshop-python.js?v=stitch-design-20261204-4','./assets/vendor/xlsx.full.min.js?v=stitch-design-20261204-4','./workshop-excel.js?v=stitch-design-20261204-4','./workshop-browser.js?v=stitch-design-20261204-4','./workshop-tools.js?v=stitch-design-20261204-4','./workshop-agent.js?v=stitch-design-20261204-4','./workshop-coach.js?v=stitch-design-20261204-4','./workshop-ui.js?v=stitch-design-20261204-4','./content.js','./curriculum.js','./scenario-courses.js','./assets/practice/reading-guide.pdf','./assets/practice/messy-orders.xlsx','./assets/practice/rename-sandbox.zip','./quality-core.js','./workflow-content.js','./workflow-core.js','./core.js','./assets/vendor/marked.umd.js','./markdown.js?v=stitch-design-20261204-4','./beginner.js','./project-runner.js','./project.js','./workflow.js','./tutor-content.js','./tutor-courses-office.js','./tutor-courses-analysis.js','./tutor-courses-skills.js','./tutor-courses-work.js','./tutor-courses-life.js','./tutor-courses-personal.js','./tutor-courses-work-next.js','./tutor-courses-media.js','./tutor-courses-life-next.js','./course-works.js','./course-works-ui.js','./tutor-courses-work-advanced.js','./tutor-courses-life-advanced.js','./tutor-courses-projects.js','./course-expansion.js','./course-library.js','./course-library-ui.js','./tutor-catalog.js','./tutor-provider.js?v=stitch-design-20261204-4','./tutor.js?v=stitch-design-20261204-4','./app.js?v=stitch-design-20261204-4','./themes.js?v=stitch-design-20261204-4','./themes.css?v=stitch-design-20261204-4','./redesign.css?v=stitch-design-20261204-4','./redesign-courses.css?v=stitch-design-20261204-4','./redesign-workshop.css?v=stitch-design-20261204-4','./home-ui.js?v=stitch-design-20261204-4','./lab-ui.js?v=stitch-design-20261204-4','./assets/fonts/fonts.css','./favicon.svg','./manifest.webmanifest'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key=>key.startsWith('qicheng-static-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
    return response;
  }).catch(()=>caches.open(CACHE).then(cache=>cache.match(event.request).then(cached=>cached || (event.request.mode==='navigate'?cache.match('./index.html'):Response.error())))));
});
