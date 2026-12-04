/* Static assets only. Learning data stays in the browser, outside this cache. */
const CACHE = 'qicheng-static-v48';
const ASSETS = ['./','./index.html','./styles.css?v=font-size-20261204-2','./details.css?v=font-size-20261204-2','./project.css?v=font-size-20261204-2','./workflow.css?v=font-size-20261204-2','./tutor.css?v=font-size-20261204-2','./workshop.css?v=font-size-20261204-2','./workshop-content.js?v=font-size-20261204-2','./workshop-catalog.js?v=font-size-20261204-2','./workshop-core.js?v=font-size-20261204-2','./workshop-project.js?v=font-size-20261204-2','./workshop-review.js?v=font-size-20261204-2','./workshop-preview.js?v=font-size-20261204-2','./workshop-assets.js?v=font-size-20261204-2','./workshop-python.js?v=font-size-20261204-2','./assets/vendor/xlsx.full.min.js?v=font-size-20261204-2','./workshop-excel.js?v=font-size-20261204-2','./workshop-browser.js?v=font-size-20261204-2','./workshop-tools.js?v=font-size-20261204-2','./workshop-agent.js?v=font-size-20261204-2','./workshop-coach.js?v=font-size-20261204-2','./workshop-ui.js?v=font-size-20261204-2','./content.js','./curriculum.js','./scenario-courses.js','./assets/practice/reading-guide.pdf','./assets/practice/messy-orders.xlsx','./assets/practice/rename-sandbox.zip','./quality-core.js','./workflow-content.js','./workflow-core.js','./core.js','./assets/vendor/marked.umd.js','./markdown.js?v=font-size-20261204-2','./beginner.js','./project-runner.js','./project.js','./workflow.js','./tutor-content.js','./tutor-courses-office.js','./tutor-courses-analysis.js','./tutor-courses-skills.js','./tutor-courses-work.js','./tutor-courses-life.js','./tutor-courses-personal.js','./tutor-courses-work-next.js','./tutor-courses-media.js','./tutor-courses-life-next.js','./course-works.js','./course-works-ui.js','./tutor-courses-work-advanced.js','./tutor-courses-life-advanced.js','./tutor-courses-projects.js','./course-expansion.js','./course-library.js','./course-library-ui.js','./tutor-catalog.js','./tutor-provider.js?v=font-size-20261204-2','./tutor.js?v=font-size-20261204-2','./app.js?v=font-size-20261204-2','./themes.js?v=font-size-20261204-2','./typography.js?v=font-size-20261204-2','./typography.css?v=font-size-20261204-2','./themes.css?v=font-size-20261204-2','./redesign.css?v=font-size-20261204-2','./redesign-courses.css?v=font-size-20261204-2','./redesign-workshop.css?v=font-size-20261204-2','./home-ui.js?v=font-size-20261204-2','./lab-ui.js?v=font-size-20261204-2','./assets/fonts/fonts.css','./favicon.svg','./manifest.webmanifest'];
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
