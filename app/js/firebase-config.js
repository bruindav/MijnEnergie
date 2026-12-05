// fix-2: koppeling met de Firebase van de eigenaar van deze installatie (project mijnenergie-53848).
// Deze gegevens zijn NIET geheim: ze staan altijd in de webpagina. De beveiliging zit in het
// inloggen en in de Firestore-regels (firebase/firestore.rules), die alleen de eigenaar toelaten.
// Zet op null voor een installatie zonder cloudopslag: dan werkt de app alleen lokaal.
// Analytics (measurementId) wordt bewust niet gebruikt.
export const firebaseConfig = {
  apiKey: 'AIzaSyCm-KsLUC2m_T206juL6G1GHlkhBZOQdEc',
  authDomain: 'mijnenergie-53848.firebaseapp.com',
  projectId: 'mijnenergie-53848',
  storageBucket: 'mijnenergie-53848.firebasestorage.app',
  messagingSenderId: '660022466396',
  appId: '1:660022466396:web:4afb32607b3d40425d5399',
};
