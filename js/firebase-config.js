// =========================================================================
// CONFIGURAÇÃO DO FIREBASE (CLOUD FIRESTORE + AUTHENTICATION)
// Substitua os valores abaixo pelos dados do seu projeto no Firebase Console.
// Enquanto mantiver "COLE_SUA_API_KEY_AQUI", o app rodará em Modo Local (Demo).
// =========================================================================

export const firebaseConfig = {
  apiKey: "COLE_SUA_API_KEY_AQUI",
  authDomain: "seu-projeto.firebaseapp.com",
  projectId: "seu-projeto",
  storageBucket: "seu-projeto.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:000000000000"
};

export const isFirebaseConfigured = () => {
  return firebaseConfig.apiKey && !firebaseConfig.apiKey.includes("COLE_SUA");
};