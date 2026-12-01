// =========================================================================
// CONFIGURAÇÃO DO FIREBASE (CLOUD FIRESTORE + AUTHENTICATION)
// Substitua os valores abaixo pelos dados do seu projeto no Firebase Console.
// Enquanto mantiver "COLE_SUA_API_KEY_AQUI", o app rodará em Modo Local (Demo).
// =========================================================================

export const firebaseConfig = {
  apiKey: "AIzaSyDd7JuwnID3Nu9aL9FAKqDRiMgQ9uFEmdI",
  authDomain: "deleite-doces.firebaseapp.com",
  projectId: "deleite-doces",
  storageBucket: "deleite-doces.firebasestorage.app",
  messagingSenderId: "194758089963",
  appId: "1:194758089963:web:27e7777597e0c3cc9932ae",
  measurementId: "G-HZFH5NYNF0"
};

export const isFirebaseConfigured = () => {
  return firebaseConfig.apiKey && !firebaseConfig.apiKey.includes("COLE_SUA");
};