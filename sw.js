/* Hey Ana – Service Worker für Benachrichtigungen.
   Diese Datei muss neben der index.html liegen (gleiches Verzeichnis,
   z. B. zusammen auf GitHub Pages hochladen).
   Es gibt keinen Push-Server: Die Meldungen erzeugt die laufende App
   selbst (offen oder im Hintergrund) und zeigt sie über diese
   Registration an. Komplett geschlossen kann die App nichts schicken.
   Ein Klick auf eine Meldung bringt die App wieder nach vorne. */
"use strict";

self.addEventListener("install", function(event){
  self.skipWaiting();
});

self.addEventListener("activate", function(event){
  event.waitUntil(self.clients.claim());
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
