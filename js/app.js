import { db } from './db.js';
import { isFirebaseConfigured } from './firebase-config.js';

class DeLeiteApp {
  constructor() {
    this.user = null;
    this.state = {
      categories: [],
      ingredients: [],
      products: [],
      stock_movements: [],
      events: [],
      cash_sessions: [],
      transactions: [],
      goals: [],
      fixed_costs: []
    };
    this.cart = [];
    this.tempRecipe = [];
    this.tempEventItems = [];
    this.charts = {};
    this.init();
  }

  init() {
    const badge = document.getElementById('firebase-status-badge');
    badge.textContent = isFirebaseConfigured()
      ? '🔥 Firebase Conectado'
      : '⚡ Modo Demonstração Local (Sem servidor)';

    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    document.getElementById('filter-date-start').value = firstDay.toISOString().split('T')[0];
    document.getElementById('filter-date-end').value = today.toISOString().split('T')[0];

    this.bindEvents();

    db.observeAuthState((user) => {
      if (user) this.startSession(user);
    });
  }

  bindEvents() {
    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value;
      const pass = document.getElementById('login-password').value;
      try {
        const user = await db.login(email, pass);
        this.startSession(user);
      } catch (err) {
        alert(err.message);
      }
    });

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => this.navigate(btn.dataset.view));
    });

    document.getElementById('pdv-point').addEventListener('change', (e) => {
      document.getElementById('pdv-event-group').style.display = e.target.value === 'Evento' ? 'block' : 'none';
    });

    document.getElementById('category-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = document.getElementById('new-category-name').value.trim();
      if (!nome) return;
      await db.saveItem('categories', { nome });
      document.getElementById('new-category-name').value = '';
      await this.loadAllData();
    });

    document.getElementById('product-form').addEventListener('submit', (e) => this.saveProduct(e));
    document.getElementById('ingredient-form').addEventListener('submit', (e) => this.saveIngredient(e));
    document.getElementById('stock-form').addEventListener('submit', (e) => this.saveStockMovement(e));
    document.getElementById('event-form').addEventListener('submit', (e) => this.saveEvent(e));
    document.getElementById('transaction-form').addEventListener('submit', (e) => this.saveManualTransaction(e));
    document.getElementById('goal-form').addEventListener('submit', (e) => this.saveMonthlyGoal(e));
    document.getElementById('fixed-cost-form').addEventListener('submit', (e) => this.saveFixedCost(e));
  }

  loginDemo(role) {
    const demoUser = {
      email: role === 'dono' ? 'dono@deleitedoces.com' : 'equipe@deleitedoces.com',
      role
    };
    localStorage.setItem('deleite_demo_session', JSON.stringify(demoUser));
    this.startSession(demoUser);
  }

  async startSession(user) {
    this.user = user;
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    document.getElementById('user-role-badge').textContent =
      `Perfil: ${user.role === 'dono' ? 'Dono (Admin)' : 'Funcionário'}`;

    document.querySelectorAll('.owner-only').forEach(el => {
      el.style.display = user.role === 'dono' ? '' : 'none';
    });

    await this.loadAllData();
  }

  async logout() {
    localStorage.removeItem('deleite_demo_session');
    await db.logout();
    location.reload();
  }

  async loadAllData() {
    const collections = ['categories', 'ingredients', 'products', 'stock_movements', 'events', 'cash_sessions', 'transactions', 'goals', 'fixed_costs'];
    for (const col of collections) {
      this.state[col] = await db.getAll(col);
    }
    this.refreshUI();
  }

  refreshUI() {
    this.populateCategorySelects();
    this.renderDashboard();
    this.renderPDVProducts();
    this.renderCatalog();
    this.renderStock();
    this.renderEvents();
    this.renderFinanceiro();
    this.renderGoalsAndFixed();
  }

  navigate(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    document.getElementById(`view-${viewId}`).classList.add('active');
    document.querySelector(`.nav-item[data-view="${viewId}"]`).classList.add('active');
  }

  formatMoney(val) {
    return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  populateCategorySelects() {
    const filterCat = document.getElementById('filter-category');
    const prodCat = document.getElementById('prod-category');
    const opts = this.state.categories.map(c => `<option value="${c.id}">${c.nome}</option>`).join('');
    filterCat.innerHTML = `<option value="todas">Todas as Categorias</option>` + opts;
    prodCat.innerHTML = opts;
  }

  // ==================== DASHBOARD & RELATÓRIOS ====================
  getFilteredSales() {
    const start = document.getElementById('filter-date-start').value;
    const end = document.getElementById('filter-date-end').value;
    const point = document.getElementById('filter-point').value;
    const catId = document.getElementById('filter-category').value;

    return this.state.transactions.filter(tx => {
      if (tx.tipo !== 'venda') return false;
      const txDate = tx.data.split('T')[0];
      if (start && txDate < start) return false;
      if (end && txDate > end) return false;
      if (point !== 'todos' && tx.pontoVenda !== point) return false;
      if (catId !== 'todas') {
        const hasCat = (tx.itens || []).some(it => {
          const prod = this.state.products.find(p => p.id === it.productId);
          return prod && prod.categoriaId === catId;
        });
        if (!hasCat) return false;
      }
      return true;
    });
  }

  renderDashboard() {
    const sales = this.getFilteredSales();
    const revenue = sales.reduce((acc, s) => acc + Number(s.valor), 0);
    const estCost = sales.reduce((acc, s) => acc + Number(s.custoEstimado || 0), 0);
    const cashBalance = this.calculateCashBalance();

    const lowProds = this.state.products.filter(p => {
      if (!p.ativo) return false;
      const total = Object.values(p.estoquePorPonto || {}).reduce((a, b) => a + b, 0);
      return total <= (p.estoqueMinimo || 5);
    });
    const lowIngs = this.state.ingredients.filter(i => i.estoqueAtual <= i.estoqueMinimo);
    const totalAlerts = lowProds.length + lowIngs.length;

    document.getElementById('kpi-revenue').textContent = this.formatMoney(revenue);
    document.getElementById('kpi-cash').textContent = this.formatMoney(cashBalance);
    document.getElementById('kpi-profit').textContent = this.formatMoney(revenue - estCost);
    document.getElementById('kpi-alerts').textContent = `${totalAlerts} itens`;

    const banner = document.getElementById('low-stock-banner');
    if (totalAlerts > 0) {
      banner.classList.remove('hidden');
      const names = [
        ...lowProds.map(p => `${p.nome} (Produto)`),
        ...lowIngs.map(i => `${i.nome} (Insumo)`)
      ];
      banner.innerHTML = `⚠️ <strong>Atenção — Estoque Baixo:</strong> ${names.join(', ')}`;
    } else {
      banner.classList.add('hidden');
    }

    const tbody = document.getElementById('dashboard-sales-tbody');
    tbody.innerHTML = sales.map(s => `
      <tr>
        <td>${new Date(s.data).toLocaleDateString('pt-BR')}</td>
        <td><span class="badge badge-active">${s.pontoVenda}</span></td>
        <td>${s.descricao}</td>
        <td><strong>${this.formatMoney(s.valor)}</strong></td>
      </tr>
    `).join('') || '<tr><td colspan="4" class="muted">Nenhuma venda no filtro selecionado.</td></tr>';

    this.renderCharts(sales);
  }

  renderCharts(sales) {
    const byPoint = { Cantina: 0, Evento: 0, Avulso: 0 };
    const productCount = {};

    sales.forEach(s => {
      if (byPoint[s.pontoVenda] !== undefined) byPoint[s.pontoVenda] += Number(s.valor);
      (s.itens || []).forEach(it => {
        productCount[it.nome] = (productCount[it.nome] || 0) + Number(it.qtd);
      });
    });

    if (this.charts.points) this.charts.points.destroy();
    this.charts.points = new Chart(document.getElementById('chart-points'), {
      type: 'doughnut',
      data: {
        labels: Object.keys(byPoint),
        datasets: [{
          data: Object.values(byPoint),
          backgroundColor: ['#748963', '#3B1E14', '#C49A6C']
        }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });

    if (this.charts.products) this.charts.products.destroy();
    this.charts.products = new Chart(document.getElementById('chart-top-products'), {
      type: 'bar',
      data: {
        labels: Object.keys(productCount),
        datasets: [{
          label: 'Unidades Vendidas',
          data: Object.values(productCount),
          backgroundColor: '#748963',
          borderRadius: 8
        }]
      },
      options: { responsive: true, maintainAspectRatio: false }
    });
  }

  exportCSV() {
    const sales = this.getFilteredSales();
    let csv = 'Data;Ponto de Venda;Descricao;Valor (R$)\n';
    sales.forEach(s => {
      csv += `${new Date(s.data).toLocaleDateString('pt-BR')};${s.pontoVenda};"${s.descricao}";${s.valor.toFixed(2)}\n`;
    });
    const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `relatorio-deleite-doces-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  }

  // ==================== PDV / VENDA RÁPIDA ====================
  renderPDVProducts() {
    const point = document.getElementById('pdv-point').value;
    const query = document.getElementById('pdv-search').value.toLowerCase();

    const evtSelect = document.getElementById('pdv-event-select');
    evtSelect.innerHTML = this.state.events
      .filter(e => e.status === 'Aberto')
      .map(e => `<option value="${e.id}">${e.nome} (${e.data})</option>`).join('');

    const activeProducts = this.state.products.filter(p =>
      p.ativo && (p.nome.toLowerCase().includes(query) || (p.variacao || '').toLowerCase().includes(query))
    );

    const grid = document.getElementById('pdv-product-grid');
    grid.innerHTML = activeProducts.map(p => {
      const stkKey = point === 'Avulso' ? 'Producao' : point;
      const available = (p.estoquePorPonto && p.estoquePorPonto[stkKey]) || 0;
      return `
        <button type="button" class="pdv-item-btn" onclick="app.addToCart('${p.id}')">
          <div>
            <strong>${p.nome}</strong>
            <small style="display:block">${p.variacao || 'Padrão'}</small>
          </div>
          <div>
            <span class="pdv-price">${this.formatMoney(p.precoVenda)}</span>
            <small style="display:block">Disp. (${stkKey}): ${available} un</small>
          </div>
        </button>
      `;
    }).join('');
  }

  addToCart(productId) {
    const prod = this.state.products.find(p => p.id === productId);
    if (!prod) return;
    const existing = this.cart.find(c => c.productId === productId);
    if (existing) existing.qtd += 1;
    else this.cart.push({ productId, nome: prod.nome, preco: prod.precoVenda, custo: prod.custoTotal || 0, qtd: 1 });
    this.renderCart();
  }

  changeCartQty(productId, delta) {
    const idx = this.cart.findIndex(c => c.productId === productId);
    if (idx < 0) return;
    this.cart[idx].qtd += delta;
    if (this.cart[idx].qtd <= 0) this.cart.splice(idx, 1);
    this.renderCart();
  }

  renderCart() {
    const container = document.getElementById('pdv-cart-items');
    if (this.cart.length === 0) {
      container.innerHTML = '<p class="muted">Nenhum item adicionado.</p>';
      document.getElementById('pdv-total').textContent = 'R$ 0,00';
      return;
    }
    let total = 0;
    container.innerHTML = this.cart.map(item => {
      total += item.preco * item.qtd;
      return `
        <div class="cart-row">
          <div>
            <strong>${item.nome}</strong>
            <small style="display:block">${this.formatMoney(item.preco)} un</small>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <button class="btn btn-outline btn-sm" onclick="app.changeCartQty('${item.productId}', -1)">-</button>
            <strong>${item.qtd}</strong>
            <button class="btn btn-outline btn-sm" onclick="app.changeCartQty('${item.productId}', 1)">+</button>
          </div>
        </div>
      `;
    }).join('');
    document.getElementById('pdv-total').textContent = this.formatMoney(total);
  }

  async finalizeSale() {
    if (this.cart.length === 0) return alert('Adicione pelo menos um produto ao carrinho.');

    const point = document.getElementById('pdv-point').value;
    const stkKey = point === 'Avulso' ? 'Producao' : point;
    const note = document.getElementById('pdv-note').value.trim();
    const eventoId = point === 'Evento' ? document.getElementById('pdv-event-select').value : null;

    let total = 0;
    let totalCost = 0;

    for (const item of this.cart) {
      total += item.preco * item.qtd;
      totalCost += item.custo * item.qtd;

      const prod = this.state.products.find(p => p.id === item.productId);
      if (prod) {
        prod.estoquePorPonto = prod.estoquePorPonto || { Producao: 0, Cantina: 0, Evento: 0 };
        prod.estoquePorPonto[stkKey] = Math.max(0, (prod.estoquePorPonto[stkKey] || 0) - item.qtd);
        await db.saveItem('products', prod);

        await db.saveItem('stock_movements', {
          itemNome: prod.nome,
          operacao: 'saida',
          ponto: stkKey,
          qtd: item.qtd,
          data: new Date().toISOString()
        });
      }
    }

    if (eventoId) {
      const evt = this.state.events.find(e => e.id === eventoId);
      if (evt) {
        evt.vendasTotal = (evt.vendasTotal || 0) + total;
        evt.lucroFinal = evt.vendasTotal - (evt.custoEvento || 0);
        await db.saveItem('events', evt);
      }
    }

    const itemsSummary = this.cart.map(c => `${c.qtd}x ${c.nome}`).join(', ');
    await db.saveItem('transactions', {
      tipo: 'venda',
      pontoVenda: point,
      eventoId,
      descricao: note ? `${itemsSummary} (${note})` : itemsSummary,
      valor: total,
      custoEstimado: totalCost,
      itens: [...this.cart],
      data: new Date().toISOString()
    });

    this.cart = [];
    document.getElementById('pdv-note').value = '';
    this.renderCart();
    await this.loadAllData();
    alert('Venda registrada com sucesso e estoque atualizado!');
  }

  // ==================== CATÁLOGO, INSUMOS & FICHA TÉCNICA POR GRAMA ====================
  switchCatalogTab(tabName, btn) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.catalog-tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${tabName}`).classList.add('active');
  }

  renderCatalog() {
    const prodList = document.getElementById('products-list');
    prodList.innerHTML = this.state.products.map(p => {
      const cat = this.state.categories.find(c => c.id === p.categoriaId);
      const margin = p.precoVenda > 0 ? (((p.precoVenda - (p.custoTotal || 0)) / p.precoVenda) * 100).toFixed(0) : 0;
      const totalStk = Object.values(p.estoquePorPonto || {}).reduce((a, b) => a + b, 0);

      return `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:start;">
            <div>
              <span class="badge ${p.ativo ? 'badge-active' : 'badge-inactive'}">${p.ativo ? 'Ativo' : 'Sazonal/Inativo'}</span>
              <small class="muted" style="margin-left:6px;">${cat ? cat.nome : ''}</small>
              <h3 style="margin-top:6px;">${p.nome}</h3>
              <p class="muted">${p.variacao || 'Sem variação'}</p>
            </div>
            <strong style="font-size:1.15rem; color:var(--sage-dark);">${this.formatMoney(p.precoVenda)}</strong>
          </div>
          <div style="margin-top:0.8rem; font-size:0.85rem; border-top:1px solid var(--border); padding-top:0.6rem;">
            <div>Estoque Total: <strong>${totalStk} un</strong></div>
            <div class="owner-only">Custo: <strong>${this.formatMoney(p.custoTotal)}</strong> | Margem: <strong class="text-green">${margin}%</strong></div>
          </div>
          <div style="margin-top:0.8rem; display:flex; gap:0.5rem; flex-wrap:wrap;">
            <button class="btn btn-outline btn-sm" onclick="app.openProductModal('${p.id}')">✏️ Editar / Custo</button>
            <button class="btn btn-outline btn-sm" onclick="app.toggleProductActive('${p.id}')">${p.ativo ? 'Pausar' : 'Ativar'}</button>
            <button class="btn btn-outline btn-sm" onclick="app.deleteProduct('${p.id}')" title="Excluir produto">🗑️</button>
          </div>
        </div>
      `;
    }).join('');

    document.getElementById('ingredients-tbody').innerHTML = this.state.ingredients.map(i => `
      <tr>
        <td><strong>${i.nome}</strong>${i.precoPacote ? `<br><small class="muted">Pacote: ${this.formatMoney(i.precoPacote)} / ${i.tamanhoPacote}${i.unidade}</small>` : ''}</td>
        <td>${i.unidade}</td>
        <td class="owner-only"><strong>R$ ${Number(i.custoUnitario).toFixed(4)} / ${i.unidade}</strong></td>
        <td><span class="badge ${i.estoqueAtual <= i.estoqueMinimo ? 'badge-warn' : 'badge-active'}">${i.estoqueAtual} ${i.unidade}</span></td>
        <td>${i.estoqueMinimo} ${i.unidade}</td>
        <td><button class="btn btn-outline btn-sm" onclick="app.deleteIngredient('${i.id}')">🗑️</button></td>
      </tr>
    `).join('');

    document.getElementById('categories-list').innerHTML = this.state.categories.map(c => `
      <span class="chip">${c.nome} <button style="border:none;background:none;cursor:pointer;" onclick="app.deleteCategory('${c.id}')">✖</button></span>
    `).join('');
  }

  openProductModal(productId = null) {
    this.tempRecipe = [];
    document.getElementById('product-form').reset();
    document.getElementById('prod-id').value = '';

    const select = document.getElementById('recipe-ingredient-select');
    select.innerHTML = this.state.ingredients
      .map(i => `<option value="${i.id}">${i.nome} (R$ ${Number(i.custoUnitario).toFixed(4)}/${i.unidade})</option>`).join('');

    if (productId) {
      const p = this.state.products.find(x => x.id === productId);
      if (p) {
        document.getElementById('prod-id').value = p.id;
        document.getElementById('prod-name').value = p.nome;
        document.getElementById('prod-category').value = p.categoriaId;
        document.getElementById('prod-variation').value = p.variacao || '';
        document.getElementById('prod-price').value = p.precoVenda;
        document.getElementById('prod-min-stock').value = p.estoqueMinimo || 5;
        document.getElementById('prod-active').value = String(p.ativo);
        this.tempRecipe = [...(p.fichaTecnica || [])];
      }
    }
    this.onRecipeIngredientChange();
    this.renderRecipeList();
    document.getElementById('modal-product').classList.remove('hidden');
  }

  onRecipeIngredientChange() {
    const ingredientId = document.getElementById('recipe-ingredient-select').value;
    const ing = this.state.ingredients.find(i => i.id === ingredientId);
    document.getElementById('recipe-unit-cost').value = ing ? Number(ing.custoUnitario).toFixed(4) : '';
  }

  async addRecipeItem() {
    const ingredientId = document.getElementById('recipe-ingredient-select').value;
    const unitCost = parseFloat(document.getElementById('recipe-unit-cost').value);
    const qtd = parseFloat(document.getElementById('recipe-qty').value);
    if (!ingredientId || !qtd || qtd <= 0) return;

    // Se o usuário ajustou o custo por grama na hora, atualiza no cadastro do insumo também
    const ing = this.state.ingredients.find(i => i.id === ingredientId);
    if (ing && !isNaN(unitCost) && unitCost >= 0 && unitCost !== ing.custoUnitario) {
      ing.custoUnitario = unitCost;
      await db.saveItem('ingredients', ing);
    }

    this.tempRecipe.push({ ingredientId, qtd, custoUnitarioSnapshot: unitCost });
    document.getElementById('recipe-qty').value = '';
    this.renderRecipeList();
  }

  renderRecipeList() {
    let cost = 0;
    const ul = document.getElementById('recipe-items-list');
    ul.innerHTML = this.tempRecipe.map((item, idx) => {
      const ing = this.state.ingredients.find(i => i.id === item.ingredientId);
      const unitC = item.custoUnitarioSnapshot !== undefined ? item.custoUnitarioSnapshot : (ing ? ing.custoUnitario : 0);
      const itemCost = unitC * item.qtd;
      cost += itemCost;
      return `
        <li>
          <span>${ing ? ing.nome : 'Insumo'} — <strong>${item.qtd}${ing ? ing.unidade : ''}</strong> x R$ ${Number(unitC).toFixed(4)}</span>
          <span><strong>${this.formatMoney(itemCost)}</strong> <button type="button" style="border:none;background:none;color:red;cursor:pointer;" onclick="app.removeRecipeItem(${idx})">✖</button></span>
        </li>
      `;
    }).join('');

    document.getElementById('prod-cost-display').textContent = this.formatMoney(cost);
    this.currentCalculatedCost = cost;
    this.recalcProductMargin();
  }

  removeRecipeItem(idx) {
    this.tempRecipe.splice(idx, 1);
    this.renderRecipeList();
  }

  recalcProductMargin() {
    const price = parseFloat(document.getElementById('prod-price').value) || 0;
    const cost = this.currentCalculatedCost || 0;
    const margin = price > 0 ? (((price - cost) / price) * 100).toFixed(1) : 0;
    document.getElementById('prod-margin-display').textContent = `${margin}%`;
  }

  async saveProduct(e) {
    e.preventDefault();
    const id = document.getElementById('prod-id').value;
    const existing = this.state.products.find(p => p.id === id);

    const product = {
      id: id || undefined,
      nome: document.getElementById('prod-name').value.trim(),
      categoriaId: document.getElementById('prod-category').value,
      variacao: document.getElementById('prod-variation').value.trim(),
      precoVenda: parseFloat(document.getElementById('prod-price').value),
      estoqueMinimo: parseInt(document.getElementById('prod-min-stock').value, 10),
      ativo: document.getElementById('prod-active').value === 'true',
      fichaTecnica: this.tempRecipe,
      custoTotal: this.currentCalculatedCost || 0,
      estoquePorPonto: existing ? existing.estoquePorPonto : { Producao: 0, Cantina: 0, Evento: 0 }
    };

    await db.saveItem('products', product);
    this.closeModals();
    await this.loadAllData();
  }

  async toggleProductActive(id) {
    const prod = this.state.products.find(p => p.id === id);
    if (!prod) return;
    prod.ativo = !prod.ativo;
    await db.saveItem('products', prod);
    await this.loadAllData();
  }

  async deleteProduct(id) {
    if (confirm('Excluir este produto do catálogo?')) {
      await db.deleteItem('products', id);
      await this.loadAllData();
    }
  }

  openIngredientModal() {
    document.getElementById('ingredient-form').reset();
    document.getElementById('ing-calculated-unit-cost').textContent = 'R$ 0,0000 / g';
    document.getElementById('modal-ingredient').classList.remove('hidden');
  }

  calcIngredientUnitCost() {
    const price = parseFloat(document.getElementById('ing-pack-price').value) || 0;
    const size = parseFloat(document.getElementById('ing-pack-size').value) || 0;
    const unit = document.getElementById('ing-unit').value;
    const unitCost = size > 0 ? price / size : 0;
    document.getElementById('ing-calculated-unit-cost').textContent = `R$ ${unitCost.toFixed(4)} / ${unit}`;
    return unitCost;
  }

  async saveIngredient(e) {
    e.preventDefault();
    const precoPacote = parseFloat(document.getElementById('ing-pack-price').value) || 0;
    const tamanhoPacote = parseFloat(document.getElementById('ing-pack-size').value) || 1;
    const custoUnitario = tamanhoPacote > 0 ? precoPacote / tamanhoPacote : 0;

    await db.saveItem('ingredients', {
      nome: document.getElementById('ing-name').value.trim(),
      unidade: document.getElementById('ing-unit').value,
      precoPacote,
      tamanhoPacote,
      custoUnitario,
      estoqueAtual: parseFloat(document.getElementById('ing-stock').value),
      estoqueMinimo: parseFloat(document.getElementById('ing-min').value)
    });
    this.closeModals();
    await this.loadAllData();
  }

  async deleteIngredient(id) {
    if (confirm('Excluir este insumo?')) {
      await db.deleteItem('ingredients', id);
      await this.loadAllData();
    }
  }

  async deleteCategory(id) {
    if (confirm('Remover esta categoria?')) {
      await db.deleteItem('categories', id);
      await this.loadAllData();
    }
  }

  // ==================== ESTOQUE (PRODUTOS + INGREDIENTES) ====================
  renderStock() {
    // Tabela de Produtos
    document.getElementById('stock-matrix-tbody').innerHTML = this.state.products.map(p => {
      const stk = p.estoquePorPonto || { Producao: 0, Cantina: 0, Evento: 0 };
      const total = (stk.Producao || 0) + (stk.Cantina || 0) + (stk.Evento || 0);

      const renderPointCell = (pointKey) => `
        <div style="display:inline-flex; align-items:center; gap:6px;">
          <button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px;" onclick="app.adjustProductStock('${p.id}', '${pointKey}', -1)" title="Remover 1 unidade">-</button>
          <span style="min-width:34px; text-align:center;">${stk[pointKey] || 0} un</span>
          <button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px;" onclick="app.adjustProductStock('${p.id}', '${pointKey}', 1)" title="Adicionar 1 unidade">+</button>
        </div>
      `;

      return `
        <tr>
          <td><strong>${p.nome}</strong><br><small class="muted">${p.variacao || ''}</small></td>
          <td>${renderPointCell('Producao')}</td>
          <td>${renderPointCell('Cantina')}</td>
          <td>${renderPointCell('Evento')}</td>
          <td><span class="badge ${total <= p.estoqueMinimo ? 'badge-warn' : 'badge-active'}">${total} un</span></td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="5" class="muted">Nenhum produto cadastrado.</td></tr>';

    // Tabela de Ingredientes no Estoque
    document.getElementById('stock-ingredients-tbody').innerHTML = this.state.ingredients.map(i => `
      <tr>
        <td><strong>${i.nome}</strong></td>
        <td><span class="badge ${i.estoqueAtual <= i.estoqueMinimo ? 'badge-warn' : 'badge-active'}">${i.estoqueAtual} ${i.unidade}</span></td>
        <td>${i.estoqueMinimo} ${i.unidade}</td>
        <td>
          <div style="display:inline-flex; align-items:center; gap:6px;">
            <button type="button" class="btn btn-outline btn-sm" onclick="app.promptAdjustIngredient('${i.id}', 'saida')">- Remover</button>
            <button type="button" class="btn btn-primary btn-sm" onclick="app.promptAdjustIngredient('${i.id}', 'entrada')">+ Adicionar</button>
          </div>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="4" class="muted">Nenhum ingrediente cadastrado.</td></tr>';

    // Histórico de Movimentações
    document.getElementById('stock-history-tbody').innerHTML = this.state.stock_movements.slice(0, 30).map(m => `
      <tr>
        <td>${new Date(m.data).toLocaleDateString('pt-BR')}</td>
        <td><strong>${m.itemNome}</strong></td>
        <td>${m.operacao.toUpperCase()}</td>
        <td>${m.ponto}</td>
        <td>${m.qtd}</td>
        <td>
          <button class="btn btn-outline btn-sm" onclick="app.deleteStockMovement('${m.id}')" title="Remover do histórico">🗑️</button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="6" class="muted">Nenhuma movimentação registrada.</td></tr>';
  }

  async promptAdjustIngredient(ingredientId, operacao) {
    const ing = this.state.ingredients.find(i => i.id === ingredientId);
    if (!ing) return;

    const acaoTexto = operacao === 'entrada' ? 'ADICIONAR ao' : 'REMOVER do';
    const input = prompt(`Quantos (${ing.unidade}) deseja ${acaoTexto} estoque de "${ing.nome}"?`);
    const qtd = parseFloat(input);
    if (!qtd || qtd <= 0) return;

    if (operacao === 'entrada') {
      ing.estoqueAtual = Number(ing.estoqueAtual || 0) + qtd;
    } else {
      ing.estoqueAtual = Math.max(0, Number(ing.estoqueAtual || 0) - qtd);
    }

    await db.saveItem('ingredients', ing);
    await db.saveItem('stock_movements', {
      itemNome: `${ing.nome} (${ing.unidade})`,
      operacao,
      ponto: 'Ingredientes',
      qtd,
      data: new Date().toISOString()
    });

    await this.loadAllData();
  }

  async adjustProductStock(productId, pointKey, delta) {
    const prod = this.state.products.find(p => p.id === productId);
    if (!prod) return;

    prod.estoquePorPonto = prod.estoquePorPonto || { Producao: 0, Cantina: 0, Evento: 0 };
    const current = prod.estoquePorPonto[pointKey] || 0;
    if (delta < 0 && current <= 0) return;

    prod.estoquePorPonto[pointKey] = Math.max(0, current + delta);
    await db.saveItem('products', prod);

    await db.saveItem('stock_movements', {
      itemNome: prod.nome,
      operacao: delta > 0 ? 'entrada' : 'saida',
      ponto: pointKey,
      qtd: Math.abs(delta),
      data: new Date().toISOString()
    });

    await this.loadAllData();
  }

  async deleteStockMovement(id) {
    if (confirm('Deseja remover este registro do histórico de movimentações?')) {
      await db.deleteItem('stock_movements', id);
      await this.loadAllData();
    }
  }

  openStockModal() {
    document.getElementById('stock-form').reset();
    this.populateStockItemSelect();
    this.toggleStockDestination();
    document.getElementById('modal-stock').classList.remove('hidden');
  }

  populateStockItemSelect() {
    const type = document.getElementById('stk-item-type').value;
    const select = document.getElementById('stk-item-id');
    if (type === 'produto') {
      select.innerHTML = this.state.products.map(p => `<option value="${p.id}">${p.nome}</option>`).join('');
      document.getElementById('stk-point-group').style.display = 'block';
    } else {
      select.innerHTML = this.state.ingredients.map(i => `<option value="${i.id}">${i.nome} (${i.unidade})</option>`).join('');
      document.getElementById('stk-point-group').style.display = 'none';
    }
  }

  toggleStockDestination() {
    const op = document.getElementById('stk-op').value;
    const isTransf = op === 'transferencia';
    document.getElementById('stk-dest-group').classList.toggle('hidden', !isTransf);
    document.getElementById('stk-point-label').textContent = isTransf ? 'Ponto de Origem' : 'Ponto de Estoque';
  }

  async saveStockMovement(e) {
    e.preventDefault();
    const type = document.getElementById('stk-item-type').value;
    const id = document.getElementById('stk-item-id').value;
    const op = document.getElementById('stk-op').value;
    const point = document.getElementById('stk-point').value;
    const destPoint = document.getElementById('stk-dest-point').value;
    const qtd = parseFloat(document.getElementById('stk-qty').value);

    if (type === 'produto') {
      const prod = this.state.products.find(p => p.id === id);
      prod.estoquePorPonto = prod.estoquePorPonto || { Producao: 0, Cantina: 0, Evento: 0 };

      if (op === 'entrada') prod.estoquePorPonto[point] = (prod.estoquePorPonto[point] || 0) + qtd;
      else if (op === 'saida') prod.estoquePorPonto[point] = Math.max(0, (prod.estoquePorPonto[point] || 0) - qtd);
      else if (op === 'transferencia') {
        prod.estoquePorPonto[point] = Math.max(0, (prod.estoquePorPonto[point] || 0) - qtd);
        prod.estoquePorPonto[destPoint] = (prod.estoquePorPonto[destPoint] || 0) + qtd;
      }
      await db.saveItem('products', prod);
      await db.saveItem('stock_movements', {
        itemNome: prod.nome,
        operacao: op,
        ponto: op === 'transferencia' ? `${point} → ${destPoint}` : point,
        qtd,
        data: new Date().toISOString()
      });
    } else {
      const ing = this.state.ingredients.find(i => i.id === id);
      if (op === 'entrada') ing.estoqueAtual += qtd;
      else ing.estoqueAtual = Math.max(0, ing.estoqueAtual - qtd);
      await db.saveItem('ingredients', ing);
      await db.saveItem('stock_movements', {
        itemNome: `${ing.nome} (${ing.unidade})`,
        operacao: op,
        ponto: 'Ingredientes',
        qtd,
        data: new Date().toISOString()
      });
    }

    this.closeModals();
    await this.loadAllData();
  }

  // ==================== EVENTOS ====================
  openEventModal() {
    this.tempEventItems = [];
    document.getElementById('event-form').reset();
    document.getElementById('evt-prod-select').innerHTML = this.state.products
      .filter(p => p.ativo)
      .map(p => `<option value="${p.id}">${p.nome}</option>`).join('');
    document.getElementById('evt-items-list').innerHTML = '';
    document.getElementById('modal-event').classList.remove('hidden');
  }

  addEventItem() {
    const productId = document.getElementById('evt-prod-select').value;
    const qtd = parseInt(document.getElementById('evt-prod-qty').value, 10);
    if (!productId || !qtd || qtd <= 0) return;
    const prod = this.state.products.find(p => p.id === productId);
    this.tempEventItems.push({ productId, nome: prod.nome, qtd, preco: prod.precoVenda, custo: prod.custoTotal || 0 });
    document.getElementById('evt-prod-qty').value = '';
    document.getElementById('evt-items-list').innerHTML = this.tempEventItems
      .map(i => `<li><span>${i.nome}</span><strong>${i.qtd} un</strong></li>`).join('');
  }

  async saveEvent(e) {
    e.preventDefault();
    const custoEvento = parseFloat(document.getElementById('evt-cost').value) || 0;

    for (const item of this.tempEventItems) {
      const prod = this.state.products.find(p => p.id === item.productId);
      if (prod) {
        prod.estoquePorPonto = prod.estoquePorPonto || { Producao: 0, Cantina: 0, Evento: 0 };
        prod.estoquePorPonto.Producao = Math.max(0, (prod.estoquePorPonto.Producao || 0) - item.qtd);
        prod.estoquePorPonto.Evento = (prod.estoquePorPonto.Evento || 0) + item.qtd;
        await db.saveItem('products', prod);
      }
    }

    await db.saveItem('events', {
      nome: document.getElementById('evt-name').value.trim(),
      data: document.getElementById('evt-date').value,
      local: document.getElementById('evt-location').value.trim(),
      status: 'Aberto',
      custoEvento,
      itensLevados: this.tempEventItems,
      vendasTotal: 0,
      lucroFinal: -custoEvento
    });

    this.closeModals();
    await this.loadAllData();
  }

  renderEvents() {
    document.getElementById('events-list').innerHTML = this.state.events.map(evt => {
      const levados = (evt.itensLevados || []).map(i => `${i.qtd}x ${i.nome}`).join(', ') || 'Sem carga';
      return `
        <div class="card">
          <div style="display:flex; justify-content:space-between;">
            <span class="badge ${evt.status === 'Aberto' ? 'badge-active' : 'badge-inactive'}">${evt.status}</span>
            <small class="muted">${evt.data}</small>
          </div>
          <h3 style="margin-top:6px;">${evt.nome}</h3>
          <p class="muted">📍 ${evt.local}</p>
          <div style="margin:0.8rem 0; font-size:0.86rem; background:var(--cream-bg); padding:0.7rem; border-radius:10px;">
            <div><strong>Levado:</strong> ${levados}</div>
            <div><strong>Vendido:</strong> ${this.formatMoney(evt.vendasTotal)}</div>
            <div><strong>Custo Stand:</strong> ${this.formatMoney(evt.custoEvento)}</div>
            <div><strong>Lucro Líquido:</strong> <strong class="${evt.lucroFinal >= 0 ? 'text-green' : 'text-danger'}">${this.formatMoney(evt.lucroFinal)}</strong></div>
          </div>
          ${evt.status === 'Aberto' ? `<button class="btn btn-choco btn-sm btn-block" onclick="app.closeEvent('${evt.id}')">Encerrar Evento & Devolver Sobras</button>` : ''}
        </div>
      `;
    }).join('');
  }

  async closeEvent(eventId) {
    const evt = this.state.events.find(e => e.id === eventId);
    if (!evt) return;

    for (const item of (evt.itensLevados || [])) {
      const prod = this.state.products.find(p => p.id === item.productId);
      if (prod && prod.estoquePorPonto && prod.estoquePorPonto.Evento > 0) {
        const sobra = prod.estoquePorPonto.Evento;
        prod.estoquePorPonto.Producao += sobra;
        prod.estoquePorPonto.Evento = 0;
        await db.saveItem('products', prod);
      }
    }

    evt.status = 'Encerrado';
    await db.saveItem('events', evt);
    await this.loadAllData();
    alert('Evento encerrado! Sobras do estoque de eventos foram devolvidas para a Produção.');
  }

  // ==================== FINANCEIRO & CAIXA ====================
  calculateCashBalance() {
    let totalIn = 0;
    let totalOut = 0;
    this.state.transactions.forEach(t => {
      if (t.tipo === 'venda' || t.tipo === 'suprimento') totalIn += Number(t.valor);
      else totalOut += Number(t.valor);
    });
    return totalIn - totalOut;
  }

  renderFinanceiro() {
    let totalIn = 0;
    let totalOut = 0;
    this.state.transactions.forEach(t => {
      if (t.tipo === 'venda' || t.tipo === 'suprimento') totalIn += Number(t.valor);
      else totalOut += Number(t.valor);
    });
    const balance = totalIn - totalOut;

    const openSession = this.state.cash_sessions.find(s => s.status === 'aberto');
    document.getElementById('fin-status').textContent = openSession ? '🟢 Aberto' : '🔴 Fechado';
    document.getElementById('fin-balance').textContent = this.formatMoney(balance);
    document.getElementById('fin-in').textContent = this.formatMoney(totalIn);
    document.getElementById('fin-out').textContent = this.formatMoney(totalOut);
    document.getElementById('topbar-cash-value').textContent = this.formatMoney(balance);

    const ctrlBtns = document.getElementById('cash-control-buttons');
    ctrlBtns.innerHTML = openSession
      ? `<button class="btn btn-danger" onclick="app.toggleCashSession('fechar')">Fechar Caixa</button>`
      : `<button class="btn btn-primary" onclick="app.toggleCashSession('abrir')">Abrir Caixa</button>`;

    document.getElementById('transactions-tbody').innerHTML = this.state.transactions.map(t => {
      const isPositive = t.tipo === 'venda' || t.tipo === 'suprimento';
      return `
        <tr>
          <td>${new Date(t.data).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
          <td><span class="badge ${isPositive ? 'badge-active' : 'badge-warn'}">${t.tipo.toUpperCase()}</span></td>
          <td>${t.pontoVenda || '-'}</td>
          <td>${t.descricao}</td>
          <td class="${isPositive ? 'text-green' : 'text-danger'}"><strong>${isPositive ? '+' : '-'} ${this.formatMoney(t.valor)}</strong></td>
        </tr>
      `;
    }).join('');
  }

  async toggleCashSession(action) {
    if (action === 'abrir') {
      const val = parseFloat(prompt('Valor inicial de troco no caixa (R$):', '50')) || 0;
      await db.saveItem('cash_sessions', {
        status: 'aberto',
        valorInicial: val,
        dataAbertura: new Date().toISOString(),
        operador: this.user.email
      });
      if (val > 0) {
        await db.saveItem('transactions', {
          tipo: 'suprimento',
          pontoVenda: 'Caixa',
          descricao: 'Abertura de caixa',
          valor: val,
          data: new Date().toISOString()
        });
      }
    } else {
      const openSession = this.state.cash_sessions.find(s => s.status === 'aberto');
      if (openSession) {
        openSession.status = 'fechado';
        openSession.dataFechamento = new Date().toISOString();
        openSession.valorFinal = this.calculateCashBalance();
        await db.saveItem('cash_sessions', openSession);
        alert(`Caixa fechado com saldo de ${this.formatMoney(openSession.valorFinal)}.`);
      }
    }
    await this.loadAllData();
  }

  async saveManualTransaction(e) {
    e.preventDefault();
    await db.saveItem('transactions', {
      tipo: document.getElementById('tx-type').value,
      pontoVenda: 'Caixa',
      descricao: document.getElementById('tx-desc').value.trim(),
      valor: parseFloat(document.getElementById('tx-amount').value),
      data: new Date().toISOString()
    });
    document.getElementById('transaction-form').reset();
    await this.loadAllData();
  }

  // ==================== METAS & CONTAS FIXAS ====================
  async saveMonthlyGoal(e) {
    e.preventDefault();
    const target = parseFloat(document.getElementById('goal-target-input').value);
    if (!target || target <= 0) return;
    await db.saveItem('goals', { id: 'monthly-goal', target });
    document.getElementById('goal-target-input').value = '';
    await this.loadAllData();
  }

  async saveFixedCost(e) {
    e.preventDefault();
    await db.saveItem('fixed_costs', {
      nome: document.getElementById('fc-name').value.trim(),
      valor: parseFloat(document.getElementById('fc-amount').value),
      diaVencimento: parseInt(document.getElementById('fc-due-day').value, 10),
      pagoMes: ''
    });
    document.getElementById('fixed-cost-form').reset();
    await this.loadAllData();
  }

  async payFixedCost(id) {
    const fc = this.state.fixed_costs.find(x => x.id === id);
    if (!fc) return;
    const currentMonthKey = new Date().toISOString().slice(0, 7); // Ex: "2026-12"
    if (!confirm(`Confirmar pagamento de "${fc.nome}" (${this.formatMoney(fc.valor)}) e descontar do caixa?`)) return;

    fc.pagoMes = currentMonthKey;
    await db.saveItem('fixed_costs', fc);
    await db.saveItem('transactions', {
      tipo: 'despesa',
      pontoVenda: 'Conta Fixa',
      descricao: `Conta Fixa: ${fc.nome}`,
      valor: fc.valor,
      data: new Date().toISOString()
    });

    await this.loadAllData();
  }

  async deleteFixedCost(id) {
    if (confirm('Excluir esta conta fixa?')) {
      await db.deleteItem('fixed_costs', id);
      await this.loadAllData();
    }
  }

  renderGoalsAndFixed() {
    const currentMonthKey = new Date().toISOString().slice(0, 7);
    const goalObj = this.state.goals.find(g => g.id === 'monthly-goal');
    const target = goalObj ? Number(goalObj.target) : 0;

    const monthRevenue = this.state.transactions
      .filter(t => t.tipo === 'venda' && t.data.startsWith(currentMonthKey))
      .reduce((acc, t) => acc + Number(t.valor), 0);

    const pct = target > 0 ? Math.min(100, (monthRevenue / target) * 100) : 0;
    const remaining = Math.max(0, target - monthRevenue);

    document.getElementById('goal-current-val').textContent = this.formatMoney(monthRevenue);
    document.getElementById('goal-target-val').textContent = this.formatMoney(target);
    document.getElementById('goal-progress-bar').style.width = `${pct.toFixed(1)}%`;
    document.getElementById('goal-percent-label').textContent = `${pct.toFixed(1)}% concluído`;
    document.getElementById('goal-remaining-label').textContent =
      remaining > 0 ? `Faltam ${this.formatMoney(remaining)}` : '🎉 Meta batida!';

    const totalFixed = this.state.fixed_costs.reduce((acc, c) => acc + Number(c.valor), 0);
    document.getElementById('fc-total-monthly').textContent = this.formatMoney(totalFixed);

    document.getElementById('fixed-costs-tbody').innerHTML = this.state.fixed_costs.map(fc => {
      const isPaidThisMonth = fc.pagoMes === currentMonthKey;
      return `
        <tr>
          <td><strong>${fc.nome}</strong></td>
          <td>Dia ${fc.diaVencimento}</td>
          <td><strong>${this.formatMoney(fc.valor)}</strong></td>
          <td><span class="badge ${isPaidThisMonth ? 'badge-active' : 'badge-warn'}">${isPaidThisMonth ? 'Pago no mês' : 'Pendente'}</span></td>
          <td>
            <div style="display:inline-flex; gap:6px;">
              ${!isPaidThisMonth ? `<button class="btn btn-primary btn-sm" onclick="app.payFixedCost('${fc.id}')">💸 Pagar</button>` : ''}
              <button class="btn btn-outline btn-sm" onclick="app.deleteFixedCost('${fc.id}')">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="5" class="muted">Nenhuma conta fixa cadastrada.</td></tr>';
  }

  closeModals() {
    document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
  }
}

window.app = new DeLeiteApp();