import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, getDocs, doc, setDoc, deleteDoc, getDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const STORAGE_KEY = 'deleite_doces_db_v1';

// Dados iniciais realistas baseados no cardápio da DeLeite Dóces
const SEED_DATA = {
  categories: [
    { id: 'cat-1', nome: 'Brownies' },
    { id: 'cat-2', nome: 'Copinho Brownie' },
    { id: 'cat-3', nome: 'Cookies' },
    { id: 'cat-4', nome: 'Kits & Sazonais' }
  ],
  ingredients: [
    { id: 'ing-1', nome: 'Chocolate Nobre Meio Amargo', unidade: 'g', custoUnitario: 0.055, estoqueAtual: 4500, estoqueMinimo: 1000 },
    { id: 'ing-2', nome: 'Leite Ninho / Recheio Cremoso', unidade: 'g', custoUnitario: 0.032, estoqueAtual: 3200, estoqueMinimo: 800 },
    { id: 'ing-3', nome: 'Pote Copinho 200ml + Tampa', unidade: 'un', custoUnitario: 0.85, estoqueAtual: 45, estoqueMinimo: 50 },
    { id: 'ing-4', nome: 'Saquinho Celofane + Adesivo DeLeite Dóces', unidade: 'un', custoUnitario: 0.45, estoqueAtual: 180, estoqueMinimo: 40 }
  ],
  products: [
    {
      id: 'prod-1',
      nome: 'Brownie Tradicional',
      categoriaId: 'cat-1',
      variacao: 'Casquinha crocante - 80g',
      precoVenda: 8.00,
      ativo: true,
      estoqueMinimo: 10,
      fichaTecnica: [
        { ingredientId: 'ing-1', qtd: 45 },
        { ingredientId: 'ing-4', qtd: 1 }
      ],
      custoTotal: 2.93,
      estoquePorPonto: { Producao: 28, Cantina: 15, Evento: 10 }
    },
    {
      id: 'prod-2',
      nome: 'Copinho Brownie Recheado',
      categoriaId: 'cat-2',
      variacao: 'Ninho com Nutella - 200ml',
      precoVenda: 14.00,
      ativo: true,
      estoqueMinimo: 8,
      fichaTecnica: [
        { ingredientId: 'ing-1', qtd: 60 },
        { ingredientId: 'ing-2', qtd: 80 },
        { ingredientId: 'ing-3', qtd: 1 }
      ],
      custoTotal: 6.71,
      estoquePorPonto: { Producao: 16, Cantina: 6, Evento: 12 }
    },
    {
      id: 'prod-3',
      nome: 'Cookie Gotas de Chocolate',
      categoriaId: 'cat-3',
      variacao: 'Tradicional - 90g',
      precoVenda: 9.00,
      ativo: true,
      estoqueMinimo: 6,
      fichaTecnica: [
        { ingredientId: 'ing-1', qtd: 40 },
        { ingredientId: 'ing-4', qtd: 1 }
      ],
      custoTotal: 2.65,
      estoquePorPonto: { Producao: 12, Cantina: 4, Evento: 0 }
    }
  ],
  stock_movements: [
    { id: 'mov-1', itemNome: 'Brownie Tradicional', operacao: 'entrada', ponto: 'Producao', qtd: 40, motivo: 'Fornada inicial', data: new Date().toISOString() }
  ],
  events: [
    {
      id: 'evt-1',
      nome: 'Feira da Lagoa Maior',
      data: new Date().toISOString().split('T')[0],
      local: 'Três Lagoas - MS',
      status: 'Aberto',
      custoEvento: 50.00,
      itensLevados: [
        { productId: 'prod-1', nome: 'Brownie Tradicional', qtd: 15, preco: 8.00, custo: 2.93 },
        { productId: 'prod-2', nome: 'Copinho Brownie Recheado', qtd: 12, preco: 14.00, custo: 6.71 }
      ],
      vendasTotal: 84.00,
      lucroFinal: 34.00
    }
  ],
  cash_sessions: [
    { id: 'cx-1', status: 'aberto', valorInicial: 100.00, dataAbertura: new Date().toISOString(), operador: 'Dono' }
  ],
  transactions: [
    {
      id: 'tx-1',
      tipo: 'suprimento',
      pontoVenda: 'Caixa',
      descricao: 'Abertura de caixa (Troco)',
      valor: 100.00,
      data: new Date().toISOString(),
      itens: []
    },
    {
      id: 'tx-2',
      tipo: 'venda',
      pontoVenda: 'Evento',
      eventoId: 'evt-1',
      descricao: 'Venda Feira da Lagoa (6x Copinho Brownie)',
      valor: 84.00,
      custoEstimado: 40.26,
      data: new Date().toISOString(),
      itens: [{ productId: 'prod-2', nome: 'Copinho Brownie Recheado', qtd: 6, preco: 14.00 }]
    }
  ]
};

class DataService {
  constructor() {
    this.useFirebase = isFirebaseConfigured();
    if (this.useFirebase) {
      const fbApp = initializeApp(firebaseConfig);
      this.auth = getAuth(fbApp);
      this.firestore = getFirestore(fbApp);
    } else {
      this.initLocal();
    }
  }

  initLocal() {
    if (!localStorage.getItem(STORAGE_KEY)) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_DATA));
    }
  }

  getLocalState() {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  }

  saveLocalState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  async login(email, password) {
    if (!this.useFirebase) {
      throw new Error("Configure o Firebase em js/firebase-config.js ou use os botões de Demonstração.");
    }
    const cred = await signInWithEmailAndPassword(this.auth, email, password);
    const userDoc = await getDoc(doc(this.firestore, 'users', cred.user.uid));
    const role = userDoc.exists() ? userDoc.data().role : 'dono';
    return { uid: cred.user.uid, email: cred.user.email, role };
  }

  async logout() {
    if (this.useFirebase) await signOut(this.auth);
  }

  observeAuthState(callback) {
    if (!this.useFirebase) {
      const savedDemo = localStorage.getItem('deleite_demo_session');
      callback(savedDemo ? JSON.parse(savedDemo) : null);
      return;
    }
    onAuthStateChanged(this.auth, async (fbUser) => {
      if (!fbUser) {
        callback(null);
        return;
      }
      const userDoc = await getDoc(doc(this.firestore, 'users', fbUser.uid));
      const role = userDoc.exists() ? userDoc.data().role : 'dono';
      callback({ uid: fbUser.uid, email: fbUser.email, role });
    });
  }

  async getAll(collectionName) {
    if (!this.useFirebase) {
      return this.getLocalState()[collectionName] || [];
    }
    const snap = await getDocs(collection(this.firestore, collectionName));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  async saveItem(collectionName, item) {
    if (!item.id) item.id = 'id-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    if (!this.useFirebase) {
      const state = this.getLocalState();
      const list = state[collectionName] || [];
      const idx = list.findIndex(x => x.id === item.id);
      if (idx >= 0) list[idx] = item;
      else list.unshift(item);
      state[collectionName] = list;
      this.saveLocalState(state);
      return item;
    }
    await setDoc(doc(this.firestore, collectionName, item.id), item);
    return item;
  }

  async deleteItem(collectionName, id) {
    if (!this.useFirebase) {
      const state = this.getLocalState();
      state[collectionName] = (state[collectionName] || []).filter(x => x.id !== id);
      this.saveLocalState(state);
      return;
    }
    await deleteDoc(doc(this.firestore, collectionName, id));
  }
}

export const db = new DataService();