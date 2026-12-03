/* =========================================================
   Cotizaciones TCT - configuracion de la app
   =========================================================
   La app es un sitio estatico: el navegador habla directo con
   Cloud Firestore. No hay servidor, por eso este archivo es el
   unico punto de configuracion.

   La apiKey de abajo es una "web API key" de Firebase: esta hecha
   para viajar al navegador (es publica por diseno, igual que en
   cualquier app web de Firebase). No administra el proyecto; solo
   permite hablar con Firestore segun las reglas de seguridad.
   ========================================================= */
window.TCT = {
  // Coleccion donde viven las propuestas.
  coleccion: "propuestas_cronometrada_tct",

  // Proyecto de Firebase (Cloud Firestore).
  firebase: {
    apiKey: "AIzaSyDZ-a5FFbzVVWdKIBwlSphc6D5t2uYmgts",
    authDomain: "cotizacionestct.firebaseapp.com",
    projectId: "cotizacionestct",
    storageBucket: "cotizacionestct.appspot.com",
    messagingSenderId: "1018702558213",
    appId: "1:1018702558213:web:3a3a3a3a3a3a3a3a3a3a3a",
  },
};
