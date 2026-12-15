/* Hey Ana – Service Worker: Offline-Modus, schnellerer Start,
   Benachrichtigungen.
   Diese Datei muss neben der index.html liegen (gleiches Verzeichnis,
   z. B. zusammen auf GitHub Pages hochladen).
   - Beim ersten Besuch wird die App-Shell (index.html, Manifest,
     Icons, Polaroid) in den Cache gelegt.
   - Danach startet die App sofort aus dem Cache (Cache-first);
     im Hintergrund wird per Stale-while-revalidate die frische
     Version geladen und beim nächsten Start aktiv.
   - Schriften werden ebenfalls gecacht, damit die App offline
     genauso aussieht.
   - Fahrplan-/Wetter-APIs laufen immer übers Netz; die zuletzt
     geladenen Verbindungen speichert die App selbst lokal und
     zeigt sie offline als „letzter Stand“ an.
   - Es gibt keinen Push-Server: Benachrichtigungen erzeugt die
     laufende App selbst (offen oder im Hintergrund) und zeigt sie
     über diese Registration an. Komplett geschlossen kann die App
     nichts schicken. Ein Klick bringt die App wieder nach vorne. */
"use strict";

var CACHE_VERSION = "v2";
var SHELL_CACHE = "hey-ana-shell-" + CACHE_VERSION;
var RUNTIME_CACHE = "hey-ana-runtime-" + CACHE_VERSION;
var CURRENT_CACHES = [SHELL_CACHE, RUNTIME_CACHE];

/* Basis-Verzeichnis der App. Auf GitHub Pages liegt sw.js neben der
   index.html; in der Muse-Vorschau liegt dieselbe Datei unter
   assets/ – dann ist die App eine Ebene höher. */
var BASE = self.location.href.replace(/sw\.js(?:\?.*)?$/, "");
if(/\/assets\/$/.test(BASE)) BASE = BASE.replace(/assets\/$/, "");
var INDEX_URL = BASE + "index.html";
var SHELL_URLS = [
  INDEX_URL,
  BASE + "assets/manifest.webmanifest",
  BASE + "assets/icon-192.png",
  BASE + "assets/icon-512.png",
  BASE + "assets/icon-maskable-512.png",
  BASE + "assets/apple-touch-icon.png",
  BASE + "assets/favicon-32.png",
  BASE + "assets/polaroid.jpg"
];

/* Live-Daten nie aus dem Cache: Die App kennzeichnet ihren letzten
   Stand selbst, der Service Worker mischt sich nicht ein. */
var NETWORK_ONLY_HOSTS = [
  "api.transitous.org",
  "api.open-meteo.com",
  "api.brightsky.dev"
];

self.addEventListener("install", function(event){
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function(cache){
      // Einzeln cachen, damit eine fehlende Datei nicht alles kippt.
      // cache:"reload" umgeht den HTTP-Cache, damit wirklich die
      // aktuelle Version in der Shell landet.
      return Promise.all(SHELL_URLS.map(function(url){
        return cache.add(new Request(url, {cache: "reload"}))
          .catch(function(){});
      }));
    }).then(function(){
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function(event){
  event.waitUntil(
    caches.keys().then(function(keys){
      // Alte Cache-Versionen aufräumen.
      return Promise.all(keys.map(function(key){
        if(key.indexOf("hey-ana-") === 0 &&
           CURRENT_CACHES.indexOf(key) === -1){
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function(){
      return self.clients.claim();
    })
  );
});

/* Stale-while-revalidate: sofort aus dem Cache antworten, frische
   Version im Hintergrund laden und für den nächsten Start ablegen.
   Ohne Cache-Eintrag zählt die Netzantwort; schlägt auch die fehl,
   kommt bei der Seite die gecachte index.html als Notnagel. */
function staleWhileRevalidate(event, cacheName, cacheKey, indexFallback){
  var request = event.request;
  var network = fetch(request).then(function(response){
    if(response && (response.ok || response.type === "opaque")){
      return caches.open(cacheName).then(function(cache){
        return cache.put(cacheKey, response.clone());
      }).then(function(){ return response; },
              function(){ return response; });
    }
    return response;
  });
  event.waitUntil(network.then(function(){}, function(){}));
  event.respondWith(
    caches.open(cacheName).then(function(cache){
      return cache.match(cacheKey);
    }).then(function(cached){
      if(cached) return cached;
      return network.catch(function(){
        if(!indexFallback) throw new Error("offline");
        return caches.match(INDEX_URL).then(function(fallback){
          return fallback || new Response(
            "Offline – bitte kurz Netz suchen, Ana.",
            {status: 503, headers: {"Content-Type": "text/plain; charset=utf-8"}});
        });
      });
    })
  );
}

/* Cache-first ohne Hintergrund-Update (Schriftdateien ändern sich nie). */
function cacheFirst(event, cacheName){
  var request = event.request;
  event.respondWith(
    caches.open(cacheName).then(function(cache){
      return cache.match(request).then(function(cached){
        if(cached) return cached;
        return fetch(request).then(function(response){
          if(response && (response.ok || response.type === "opaque")){
            cache.put(request, response.clone());
          }
          return response;
        });
      });
    })
  );
}

self.addEventListener("fetch", function(event){
  var request = event.request;
  if(request.method !== "GET") return;
  var url;
  try{ url = new URL(request.url); }catch(e){ return; }

  if(NETWORK_ONLY_HOSTS.indexOf(url.hostname) !== -1) return;

  // Schriften: CSS stale-while-revalidate, Dateien cache-first.
  if(url.hostname === "fonts.googleapis.com"){
    staleWhileRevalidate(event, RUNTIME_CACHE, request, false);
    return;
  }
  if(url.hostname === "fonts.gstatic.com"){
    cacheFirst(event, RUNTIME_CACHE);
    return;
  }

  if(url.origin !== self.location.origin) return;
  if(/\/sw\.js$/.test(url.pathname)) return;

  var isPage = request.mode === "navigate" ||
    (request.headers.get("accept") || "").indexOf("text/html") !== -1;
  if(isPage){
    // Die Seite selbst: sofortiger Start aus dem Cache, neue Version
    // wird im Hintergrund geladen und ist beim nächsten Start aktiv.
    staleWhileRevalidate(event, SHELL_CACHE, INDEX_URL, true);
    return;
  }
  // Icons, Polaroid, Manifest: cache-first mit Hintergrund-Update.
  staleWhileRevalidate(event, SHELL_CACHE, request, false);
});

self.addEventListener("notificationclick", function(event){
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) ||
    self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({type: "window", includeUncontrolled: true})
      .then(function(clientList){
        for(var i = 0; i < clientList.length; i++){
          var client = clientList[i];
          if("focus" in client){
            if(client.url !== target && "navigate" in client){
              return client.navigate(target).then(function(c){
                return (c || client).focus();
              }).catch(function(){ return client.focus(); });
            }
            return client.focus();
          }
        }
        if(self.clients.openWindow){
          return self.clients.openWindow(target);
        }
      })
  );
});
