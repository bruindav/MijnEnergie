// fix-2: koppeling met de Firebase van de eigenaar van deze installatie.
// Deze gegevens zijn NIET geheim: ze staan altijd in de webpagina. De beveiliging zit in het
// inloggen en in de Firestore-regels (firebase/firestore.rules), die alleen de eigenaar toelaten.
// Laat op null staan voor een installatie zonder cloudopslag: dan werkt de app alleen lokaal.
export const firebaseConfig = null;
