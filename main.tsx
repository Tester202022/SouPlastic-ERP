import React, { useState, useEffect, useCallback } from 'react';
import { 
  LayoutDashboard, 
  Package, 
  ShoppingCart, 
  DollarSign, 
  AlertTriangle,
  Plus,
  CheckCircle2,
  Clock,
  ChevronRight,
  Menu,
  X,
  FileUp,
  Loader2,
  Search,
  Filter,
  Paperclip,
  AlertCircle,
  Edit,
  ChevronDown,
  FileDown,
  Trash2,
  Minus,
  Users,
  Eye,
  Printer,
  FileText,
  Camera,
  Check,
  Truck,
  LogOut,
  LogIn
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import { QRCodeCanvas } from 'qrcode.react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { auth, db, loginWithGoogle, logout, onAuthStateChanged } from './firebase';
import { collection, onSnapshot, query, orderBy, doc, setDoc, updateDoc, deleteDoc, addDoc, getDocs, getDoc } from 'firebase/firestore';

// --- Types ---
interface Client {
  id: string;
  name: string;
  cnpj: string;
  address: string;
  phone: string;
}

interface Product {
  id: string; // Código do produto
  name: string;
  type: 'Sacola' | 'Saco' | 'Envelope' | 'Bobina';
  width: number;
  height: number;
  micra: number;
  color: string;
  weightPerThousand: number; // kg/milheiro
  extrusion: string; // Valor da extrusão
  cutting: string;   // Valor do corte
  materialMix: { materialId: number; percentage: number }[];
}

interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  calculatedWeight: number;
}

interface Order {
  id: string;
  clientId: string;
  clientName: string;
  items: OrderItem[];
  totalValue: number;
  totalWeight: number;
  status: 'Pendente' | 'Em Produção' | 'Pronto' | 'Expedição' | 'Entregue';
  date: string;
}

interface StockItem {
  id: string;
  name: string;
  quantity: number;
  minQuantity: number;
  supplier: string;
  category: string;
  unit: string;
}

interface Label {
  id: string;
  materialId: number;
  materialName: string;
  weight: number;
  unit: string;
  supplier: string;
  batchNumber: string;
  status: 'Disponível' | 'Consumido';
  createdAt: string;
  consumedAt?: string;
}

interface FinanceItem {
  id: string;
  orderNumber?: string;
  invoiceNumber?: string;
  description: string;
  value: number;
  dueDate: string;
  status: 'Pago' | 'Pendente';
  type: 'Receber' | 'Pagar';
  category?: string;
  proofName?: string;
}

interface DashboardData {
  monthlySales: number;
  openOrdersCount: number;
  criticalStockCount: number;
  criticalStock: StockItem[];
  overdueBills: FinanceItem[];
}

interface ProductionOP {
  id: string;
  orderId: string;
  client: string;
  productId: string;
  productName: string;
  productType: string;
  quantity: number;
  finishedQuantity?: number;
  targetWeight: number;
  extrusion?: string;
  cutting?: string;
  materialMix?: { materialId: number; percentage: number }[];
  status: 'Extrusão' | 'Impressão' | 'Corte/Solda' | 'Expedição' | 'Finalizado' | 'Entregue';
  photoUrl?: string;
  history: any[];
  createdAt: string;
  finishedAt?: string;
}

// --- Components ---

const Scanner = ({ onScanSuccess }: { onScanSuccess: (text: string) => void }) => {
  useEffect(() => {
    const scanner = new Html5QrcodeScanner(
      "reader",
      { fps: 10, qrbox: { width: 250, height: 250 } },
      /* verbose= */ false
    );
    scanner.render(onScanSuccess, (error) => {
      // console.warn(error);
    });

    return () => {
      scanner.clear().catch(error => console.error("Failed to clear scanner", error));
    };
  }, [onScanSuccess]);

  return <div id="reader" className="w-full"></div>;
};

const Dashboard = ({ orders, stock, finance, production }: { 
  orders: Order[], 
  stock: StockItem[], 
  finance: FinanceItem[],
  production: ProductionOP[]
}) => {
  const data: DashboardData = {
    monthlySales: orders
      .filter(o => {
        const orderDate = new Date(o.date);
        const now = new Date();
        return orderDate.getMonth() === now.getMonth() && orderDate.getFullYear() === now.getFullYear();
      })
      .reduce((acc, o) => acc + o.totalValue, 0),
    openOrdersCount: orders.filter(o => o.status !== 'Entregue').length,
    criticalStockCount: stock.filter(s => s.quantity <= s.minQuantity).length,
    criticalStock: stock.filter(s => s.quantity <= s.minQuantity),
    overdueBills: finance.filter(f => {
      if (f.status === 'Pago') return false;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return new Date(f.dueDate) < today;
    })
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold text-slate-900">Dashboard SouPlastic</h1>
        <p className="text-slate-500">Visão geral da sua fábrica em tempo real.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-blue-50 rounded-lg">
              <Package className="text-blue-600" size={24} />
            </div>
            <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-1 rounded-full">Ativos</span>
          </div>
          <h3 className="text-slate-500 text-sm font-medium">Pedidos em Aberto</h3>
          <p className="text-2xl font-bold text-slate-900">{data.openOrdersCount} Pedidos</p>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-orange-50 rounded-lg">
              <AlertTriangle className="text-orange-600" size={24} />
            </div>
            {data.criticalStockCount > 0 && (
              <span className="text-xs font-semibold text-orange-600 bg-orange-50 px-2 py-1 rounded-full">Ação Necessária</span>
            )}
          </div>
          <h3 className="text-slate-500 text-sm font-medium">Estoque Crítico</h3>
          <p className="text-2xl font-bold text-slate-900">{data.criticalStockCount} Materiais</p>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-red-50 rounded-lg">
              <Clock className="text-red-600" size={24} />
            </div>
            {data.overdueBills.length > 0 && (
              <span className="text-xs font-semibold text-red-600 bg-red-50 px-2 py-1 rounded-full">Vencidos</span>
            )}
          </div>
          <h3 className="text-slate-500 text-sm font-medium">Contas em Atraso</h3>
          <p className="text-2xl font-bold text-slate-900">{data.overdueBills.length} Boletos</p>
        </motion.div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <h3 className="text-lg font-bold text-slate-900 mb-4">Alertas de Compra Urgente</h3>
          <div className="space-y-4">
            {(data.criticalStock || []).length === 0 ? (
              <p className="text-slate-400 text-sm italic">Nenhum alerta no momento.</p>
            ) : (
              (data.criticalStock || []).map(item => (
                <div key={item.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl">
                  <div>
                    <p className="font-semibold text-slate-800">{item.name}</p>
                    <p className="text-xs text-slate-500">Fornecedor: {item.supplier}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-red-600">{item.quantity}kg</p>
                    <p className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Mín: {item.minQuantity}kg</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <AlertCircle className="text-red-600" size={20} /> Cobrança Prioritária (Atrasados)
          </h3>
          <div className="space-y-4">
            {(data.overdueBills || []).length === 0 ? (
              <p className="text-slate-400 text-sm italic">Tudo em dia! Nenhum boleto atrasado.</p>
            ) : (
              (data.overdueBills || []).map(bill => (
                <div key={bill.id} className="flex items-center justify-between p-3 border-l-4 border-red-600 bg-red-50 rounded-r-xl">
                  <div>
                    <p className="font-semibold text-slate-800">{bill.description}</p>
                    <p className="text-xs text-red-500 font-bold">VENCIDO EM {new Date(bill.dueDate).toLocaleDateString('pt-BR')}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-red-700">R$ {bill.value.toLocaleString('pt-BR')}</p>
                    <span className="text-[10px] px-1.5 py-0.5 bg-red-600 text-white rounded font-bold uppercase animate-pulse">Atrasado</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const Stock = () => {
  const [showAdd, setShowAdd] = useState(false);
  const [showBulkEntry, setShowBulkEntry] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [generatedLabels, setGeneratedLabels] = useState<Label[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todos');
  const [editingItem, setEditingItem] = useState<StockItem | null>(null);
  const [itemToDeleteStock, setItemToDeleteStock] = useState<StockItem | null>(null);
  const [newItem, setNewItem] = useState({ 
    name: '', 
    quantity: 0, 
    minQuantity: 100, 
    supplier: '',
    category: 'Matéria Prima',
    unit: 'kg'
  });

  const { stock } = (window as any).appState || { stock: [] };

  const [bulkEntry, setBulkEntry] = useState({
    materialId: '',
    totalQuantity: 0,
    bagWeight: 25,
    supplier: '',
    batchNumber: ''
  });

  const categories = [
    'Matéria Prima', 
    'Pigmento', 
    'Tintas', 
    'Solvente', 
    'Retardador', 
    'Sacolas', 
    'Bobinas', 
    'Saco de Lixo', 
    'Outros'
  ];

  const units = ['kg', 'L', 'un', 'milheiro', 'bobina'];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDoc(collection(db, 'stock'), {
      ...newItem,
      id: Date.now()
    });
    setShowAdd(false);
    setNewItem({ 
      name: '', 
      quantity: 0, 
      minQuantity: 100, 
      supplier: '',
      category: 'Matéria Prima',
      unit: 'kg'
    });
  };

  const handleBulkEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const material = stock.find(s => s.id === bulkEntry.materialId);
    if (!material) return;

    const numBags = Math.ceil(bulkEntry.totalQuantity / bulkEntry.bagWeight);
    const labels: Label[] = [];
    const timestamp = Date.now();

    for (let i = 0; i < numBags; i++) {
      const weight = i === numBags - 1 
        ? bulkEntry.totalQuantity - (i * bulkEntry.bagWeight)
        : bulkEntry.bagWeight;
      
      const label: Label = {
        id: `LBL-${timestamp}-${i}`,
        materialId: Number(bulkEntry.materialId),
        materialName: material.name,
        weight,
        unit: material.unit,
        supplier: bulkEntry.supplier,
        batchNumber: bulkEntry.batchNumber,
        status: 'Disponível',
        createdAt: new Date().toISOString()
      };
      
      await setDoc(doc(db, 'labels', label.id), label);
      labels.push(label);
    }

    // Update stock quantity
    await updateDoc(doc(db, 'stock', material.id), {
      quantity: material.quantity + bulkEntry.totalQuantity
    });

    setGeneratedLabels(labels);
    setShowBulkEntry(false);
  };

  const handleScanSuccess = useCallback(async (decodedText: string) => {
    // Expected format: LBL-timestamp-index
    if (!decodedText.startsWith('LBL-')) return;
    
    try {
      const labelRef = doc(db, 'labels', decodedText);
      const labelSnap = await getDoc(labelRef);
      
      if (!labelSnap.exists()) {
        return alert('Etiqueta não encontrada.');
      }
      
      const labelData = labelSnap.data() as Label;
      if (labelData.status === 'Consumido') {
        return alert('Esta etiqueta já foi consumida.');
      }
      
      // Update label status
      await updateDoc(labelRef, {
        status: 'Consumido',
        consumedAt: new Date().toISOString()
      });
      
      // Update stock quantity
      const stockRef = doc(db, 'stock', labelData.materialId.toString());
      const stockSnap = await getDoc(stockRef);
      if (stockSnap.exists()) {
        const currentQty = stockSnap.data().quantity || 0;
        await updateDoc(stockRef, {
          quantity: Math.max(0, currentQty - labelData.weight)
        });
      }
      
      alert('Baixa realizada com sucesso!');
      setShowScanner(false);
    } catch (err) {
      console.error("Scan error:", err);
      alert("Erro ao processar etiqueta.");
    }
  }, []);

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    await updateDoc(doc(db, 'stock', editingItem.id.toString()), { ...editingItem });
    setEditingItem(null);
  };

  const handleDeleteStock = async () => {
    if (!itemToDeleteStock) return;
    await deleteDoc(doc(db, 'stock', itemToDeleteStock.id.toString()));
    setItemToDeleteStock(null);
  };

  const adjustQuantity = async (id: number, amount: number) => {
    const item = stock.find(s => s.id === id);
    if (!item) return;
    const newQty = Math.max(0, item.quantity + amount);
    await updateDoc(doc(db, 'stock', id.toString()), { quantity: newQty });
  };

  const filteredStock = stock.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                         item.supplier.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'Todos' || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Gestão de Estoque</h2>
          <p className="text-slate-500 text-sm">Controle de insumos, materiais e produtos acabados.</p>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => setShowScanner(true)}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors shadow-lg shadow-emerald-200"
          >
            <Search size={20} /> Ler QR Code
          </button>
          <button 
            onClick={() => setShowBulkEntry(true)}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors shadow-lg shadow-indigo-200"
          >
            <FileUp size={20} /> Entrada por Lote
          </button>
          <button 
            onClick={() => setShowAdd(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors shadow-lg shadow-blue-200"
          >
            <Plus size={20} /> Novo Material
          </button>
        </div>
      </div>

      {/* Filtros e Categorias */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
            <h3 className="text-xs font-bold text-slate-400 uppercase mb-4 tracking-wider">Categorias</h3>
            <div className="flex flex-col gap-1">
              <button 
                onClick={() => setSelectedCategory('Todos')}
                className={`text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${selectedCategory === 'Todos' ? 'bg-blue-50 text-blue-600' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                Todos os Itens
              </button>
              {categories.map(cat => (
                <button 
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${selectedCategory === cat ? 'bg-blue-50 text-blue-600' : 'text-slate-600 hover:bg-slate-50'}`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-blue-600 p-6 rounded-2xl text-white shadow-lg shadow-blue-100">
            <AlertTriangle className="mb-3 opacity-80" size={24} />
            <h4 className="font-bold mb-1">Alerta de Estoque</h4>
            <p className="text-blue-100 text-xs leading-relaxed">
              {stock.filter(i => i.quantity < i.minQuantity).length} itens estão abaixo do nível mínimo de segurança.
            </p>
          </div>
        </div>

        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input 
                type="text"
                placeholder="Pesquisar material ou fornecedor..."
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Material</th>
                    <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Categoria</th>
                    <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Quantidade</th>
                    <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Mínimo</th>
                    <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Status</th>
                    <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredStock.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-12 text-center text-slate-500">
                        Nenhum item encontrado nesta categoria.
                      </td>
                    </tr>
                  ) : (
                    filteredStock.map(item => (
                      <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="p-4">
                          <p className="font-bold text-slate-800">{item.name}</p>
                          <p className="text-[10px] text-slate-400 uppercase font-bold">{item.supplier}</p>
                        </td>
                        <td className="p-4">
                          <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-1 rounded-lg">
                            {item.category}
                          </span>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <button 
                              onClick={() => adjustQuantity(item.id, -1)}
                              className="p-1 bg-slate-100 hover:bg-red-100 hover:text-red-600 rounded transition-colors"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="font-mono font-bold text-slate-700 min-w-[40px] text-center">{item.quantity}</span>
                            <button 
                              onClick={() => adjustQuantity(item.id, 1)}
                              className="p-1 bg-slate-100 hover:bg-emerald-100 hover:text-emerald-600 rounded transition-colors"
                            >
                              <Plus size={12} />
                            </button>
                            <span className="text-[10px] text-slate-400 uppercase">{item.unit || 'kg'}</span>
                          </div>
                        </td>
                        <td className="p-4 text-slate-500 font-mono text-sm">{item.minQuantity}</td>
                        <td className="p-4">
                          {item.quantity < item.minQuantity ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-red-600 bg-red-50 px-2 py-1 rounded uppercase border border-red-100 animate-pulse">
                              <AlertTriangle size={10} /> Reposição
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-600 bg-emerald-50 px-2 py-1 rounded uppercase border border-emerald-100">
                              <CheckCircle2 size={10} /> Normal
                            </span>
                          )}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center justify-center gap-1">
                            <button 
                              onClick={() => setEditingItem(item)}
                              className="p-1.5 bg-blue-600 text-white rounded hover:opacity-80 transition-all"
                              title="Editar"
                            >
                              <Edit size={14} />
                            </button>
                            <button 
                              onClick={() => setItemToDeleteStock(item)}
                              className="p-1.5 bg-red-600 text-white rounded hover:opacity-80 transition-all"
                              title="Excluir"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showBulkEntry && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-8 w-[95%] max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-2xl font-bold text-slate-900">Entrada por Lote</h3>
                <button onClick={() => setShowBulkEntry(false)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>
              <form onSubmit={handleBulkEntrySubmit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Material</label>
                    <select 
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={bulkEntry.materialId}
                      onChange={e => setBulkEntry({...bulkEntry, materialId: e.target.value})}
                    >
                      <option value="">Selecione o material...</option>
                      {stock.map(item => (
                        <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>
                      ))}
                    </select>
                  </div>
                  
                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Quantidade Total</label>
                    <input 
                      type="number"
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono"
                      value={bulkEntry.totalQuantity}
                      onChange={e => setBulkEntry({...bulkEntry, totalQuantity: Number(e.target.value)})}
                      placeholder="Ex: 1000"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Peso por Saco/Unid</label>
                    <input 
                      type="number"
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono"
                      value={bulkEntry.bagWeight}
                      onChange={e => setBulkEntry({...bulkEntry, bagWeight: Number(e.target.value)})}
                      placeholder="Ex: 25"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Fornecedor</label>
                    <input 
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={bulkEntry.supplier}
                      onChange={e => setBulkEntry({...bulkEntry, supplier: e.target.value})}
                      placeholder="Nome do fornecedor"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Número do Lote</label>
                    <input 
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={bulkEntry.batchNumber}
                      onChange={e => setBulkEntry({...bulkEntry, batchNumber: e.target.value})}
                      placeholder="Ex: LOT-2024-001"
                    />
                  </div>
                </div>

                <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100">
                  <p className="text-sm text-blue-700 font-medium">
                    Serão geradas <span className="font-bold">{bulkEntry.bagWeight > 0 ? Math.floor(bulkEntry.totalQuantity / bulkEntry.bagWeight) : 0}</span> etiquetas individuais.
                  </p>
                </div>

                <div className="flex gap-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => setShowBulkEntry(false)}
                    className="flex-1 p-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit" 
                    className="flex-[2] bg-indigo-600 text-white p-4 rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                  >
                    Gerar Etiquetas
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {generatedLabels.length > 0 && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-8 w-[95%] max-w-4xl shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6 sticky top-0 bg-white pb-4 z-10">
                <div>
                  <h3 className="text-2xl font-bold text-slate-900">Etiquetas Geradas</h3>
                  <p className="text-slate-500 text-sm">Imprima estas etiquetas e cole nos sacos/unidades.</p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => window.print()}
                    className="p-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-all flex items-center gap-2"
                  >
                    <FileDown size={20} /> Imprimir Tudo
                  </button>
                  <button onClick={() => setGeneratedLabels([])} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                    <X size={20} />
                  </button>
                </div>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 print:block">
                {generatedLabels.map((label) => (
                  <div key={label.id} className="p-4 border-2 border-slate-200 rounded-2xl flex flex-col items-center text-center space-y-2 print:border-black print:mb-8 print:break-inside-avoid">
                    <div className="bg-white p-2 border border-slate-100 rounded-lg">
                      <QRCodeCanvas value={label.id} size={120} />
                    </div>
                    <p className="text-xs font-black text-slate-400 uppercase tracking-widest">{label.id}</p>
                    <h4 className="font-bold text-slate-900 leading-tight">{label.materialName}</h4>
                    <div className="flex gap-2 text-sm font-bold text-slate-600">
                      <span>{label.weight}{label.unit}</span>
                      <span className="text-slate-300">|</span>
                      <span>Lote: {label.batchNumber}</span>
                    </div>
                    <p className="text-[10px] text-slate-400 uppercase font-medium">{label.supplier}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showScanner && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-8 w-[95%] max-w-md shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-2xl font-bold text-slate-900">Escanear Etiqueta</h3>
                <button onClick={() => setShowScanner(false)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>
              <div className="space-y-6">
                <div className="overflow-hidden rounded-2xl border-4 border-emerald-500 shadow-lg shadow-emerald-100">
                  <Scanner onScanSuccess={handleScanSuccess} />
                </div>
                <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-100 text-center">
                  <p className="text-sm text-emerald-700 font-medium">
                    Aponte a câmera para o QR Code da etiqueta para dar baixa automática no estoque.
                  </p>
                </div>
                <button 
                  onClick={() => setShowScanner(false)}
                  className="w-full p-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                >
                  Cancelar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editingItem && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-8 w-[95%] max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-2xl font-bold text-slate-900">Editar Material</h3>
                <button onClick={() => setEditingItem(null)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>
              <form onSubmit={handleEdit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Nome do Material</label>
                    <input 
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={editingItem.name}
                      onChange={e => setEditingItem({...editingItem, name: e.target.value})}
                    />
                  </div>
                  
                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Categoria</label>
                    <select 
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={editingItem.category}
                      onChange={e => setEditingItem({...editingItem, category: e.target.value})}
                    >
                      {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Unidade</label>
                    <select 
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={editingItem.unit}
                      onChange={e => setEditingItem({...editingItem, unit: e.target.value})}
                    >
                      {units.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Quantidade Atual</label>
                    <input 
                      type="number"
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono"
                      value={editingItem.quantity}
                      onChange={e => setEditingItem({...editingItem, quantity: Number(e.target.value)})}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Mínimo de Segurança</label>
                    <input 
                      type="number"
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono"
                      value={editingItem.minQuantity}
                      onChange={e => setEditingItem({...editingItem, minQuantity: Number(e.target.value)})}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Fornecedor</label>
                    <input 
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={editingItem.supplier}
                      onChange={e => setEditingItem({...editingItem, supplier: e.target.value})}
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="flex-1 p-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit" 
                    className="flex-[2] bg-blue-600 text-white p-4 rounded-2xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-100"
                  >
                    Atualizar Material
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {itemToDeleteStock && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-8 w-[95%] max-w-sm shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold text-red-600">Excluir Material</h3>
                <button onClick={() => setItemToDeleteStock(null)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>
              <div className="space-y-4">
                <p className="text-sm text-slate-600">Tem certeza que deseja excluir <strong>{itemToDeleteStock.name}</strong> do estoque?</p>
                <div className="flex gap-3">
                  <button 
                    onClick={() => setItemToDeleteStock(null)}
                    className="flex-1 p-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                  >
                    Não
                  </button>
                  <button 
                    onClick={handleDeleteStock}
                    className="flex-1 bg-red-600 text-white p-4 rounded-2xl font-bold hover:bg-red-700 transition-all shadow-lg shadow-red-100"
                  >
                    Sim, Excluir
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAdd && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-8 w-[95%] max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-2xl font-bold text-slate-900">Novo Material</h3>
                <button onClick={() => setShowAdd(false)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>
              <form onSubmit={handleAdd} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Nome do Material</label>
                    <input 
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={newItem.name}
                      onChange={e => setNewItem({...newItem, name: e.target.value})}
                      placeholder="Ex: Polietileno Virgem"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Categoria</label>
                    <select 
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={newItem.category}
                      onChange={e => setNewItem({...newItem, category: e.target.value})}
                    >
                      {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Unidade</label>
                    <select 
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={newItem.unit}
                      onChange={e => setNewItem({...newItem, unit: e.target.value})}
                    >
                      {units.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Quantidade Atual</label>
                    <input 
                      type="number"
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono"
                      value={newItem.quantity}
                      onChange={e => setNewItem({...newItem, quantity: Number(e.target.value)})}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Mínimo de Segurança</label>
                    <input 
                      type="number"
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all font-mono"
                      value={newItem.minQuantity}
                      onChange={e => setNewItem({...newItem, minQuantity: Number(e.target.value)})}
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase mb-1 tracking-wider">Fornecedor</label>
                    <input 
                      required
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={newItem.supplier}
                      onChange={e => setNewItem({...newItem, supplier: e.target.value})}
                      placeholder="Nome da empresa fornecedora"
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-4">
                  <button 
                    type="button"
                    onClick={() => setShowAdd(false)}
                    className="flex-1 p-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit" 
                    className="flex-[2] bg-blue-600 text-white p-4 rounded-2xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-100"
                  >
                    Salvar no Estoque
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const Clients = () => {
  const [showAdd, setShowAdd] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [newClient, setNewClient] = useState({
    name: '', cnpj: '', address: '', phone: ''
  });

  const { clients } = (window as any).appState || { clients: [] };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDoc(collection(db, 'clients'), newClient);
    setShowAdd(false);
    setNewClient({ name: '', cnpj: '', address: '', phone: '' });
  };

  const filteredClients = clients.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    c.cnpj.includes(searchTerm)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Clientes</h2>
          <p className="text-slate-500 text-sm">Gerenciamento de carteira de clientes da SouPlastic.</p>
        </div>
        <button 
          onClick={() => setShowAdd(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-100 font-bold"
        >
          <Plus size={20} /> Novo Cliente
        </button>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
          <input 
            type="text"
            placeholder="Buscar por nome ou CNPJ..."
            className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 transition-all"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredClients.map(client => (
          <motion.div 
            key={client.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-all group"
          >
            <div className="flex items-start justify-between mb-4">
              <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center font-bold text-xl">
                {client.name.charAt(0)}
              </div>
              <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">{client.id}</span>
            </div>
            <h4 className="font-bold text-slate-800 text-lg mb-1 group-hover:text-blue-600 transition-colors">{client.name}</h4>
            <p className="text-sm text-slate-400 font-medium mb-4">{client.cnpj}</p>
            
            <div className="space-y-2 pt-4 border-t border-slate-50">
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <div className="w-2 h-2 rounded-full bg-slate-200" />
                <span className="truncate">{client.address}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <div className="w-2 h-2 rounded-full bg-slate-200" />
                <span>{client.phone}</span>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {showAdd && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[32px] p-8 w-[95%] max-w-md shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-8">
                <h3 className="text-2xl font-bold text-slate-800">Novo Cliente</h3>
                <button onClick={() => setShowAdd(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X size={24} />
                </button>
              </div>
              <form onSubmit={handleAdd} className="space-y-5">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-2 ml-1">Razão Social / Nome</label>
                  <input 
                    required
                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    value={newClient.name}
                    onChange={e => setNewClient({...newClient, name: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-2 ml-1">CNPJ</label>
                  <input 
                    required
                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    value={newClient.cnpj}
                    onChange={e => setNewClient({...newClient, cnpj: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-2 ml-1">Endereço</label>
                  <input 
                    required
                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    value={newClient.address}
                    onChange={e => setNewClient({...newClient, address: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-2 ml-1">Telefone</label>
                  <input 
                    required
                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                    value={newClient.phone}
                    onChange={e => setNewClient({...newClient, phone: e.target.value})}
                  />
                </div>
                <button type="submit" className="w-full bg-blue-600 text-white p-5 rounded-2xl font-bold text-lg hover:bg-blue-700 transition-all shadow-lg shadow-blue-100 mt-4">
                  Cadastrar Cliente
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const Orders = ({ production, onAdvanceOP }: { 
  production: ProductionOP[], 
  onAdvanceOP: (op: ProductionOP) => void
}) => {
  const { orders, clients, products, stock } = (window as any).appState || { orders: [], clients: [], products: [], stock: [] };
  const [showAdd, setShowAdd] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showAddClient, setShowAddClient] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [showClientResults, setShowClientResults] = useState(false);
  const [showProductResults, setShowProductResults] = useState(false);
  const [viewingOP, setViewingOP] = useState<ProductionOP | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importPreview, setImportPreview] = useState<any>(null);
  const [showImportPreview, setShowImportPreview] = useState(false);

  const [newOrder, setNewOrder] = useState<{
    clientId: string;
    items: OrderItem[];
  }>({
    clientId: '',
    items: []
  });

  const [newClient, setNewClient] = useState({
    name: '', cnpj: '', address: '', phone: ''
  });

  const [newItem, setNewItem] = useState<{
    productId: string;
    quantity: number;
    unitPrice: number;
  }>({
    productId: '',
    quantity: 0,
    unitPrice: 0
  });

  const [newProduct, setNewProduct] = useState<Product>({
    id: '', name: '', type: 'Sacola', width: 0, height: 0, micra: 0, color: '', weightPerThousand: 0, extrusion: '', cutting: '', materialMix: []
  });

  const calculateWeight = (product: Product, quantity: number) => {
    // Cálculo baseado no peso por milheiro (kg/milheiro)
    // (Quantidade / 1000) * Peso por Milheiro
    const weight = (quantity / 1000) * (product.weightPerThousand || 0);
    return weight;
  };

  const handleAddItem = () => {
    const product = products.find(p => p.id === newItem.productId);
    if (!product) return;

    const weight = calculateWeight(product, newItem.quantity);
    const item: OrderItem = {
      productId: product.id,
      productName: product.name,
      quantity: newItem.quantity,
      unitPrice: newItem.unitPrice,
      calculatedWeight: typeof weight === 'number' && !isNaN(weight) ? Number(weight.toFixed(2)) : 0
    };

    setNewOrder(prev => ({ ...prev, items: [...prev.items, item] }));
    setNewItem({ productId: '', quantity: 0, unitPrice: 0 });
  };

  const handleAddOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = clients.find(c => c.id === newOrder.clientId);
    if (!client || newOrder.items.length === 0) return;

    const totalValue = newOrder.items.reduce((acc, i) => acc + (i.quantity * i.unitPrice), 0);
    const totalWeight = newOrder.items.reduce((acc, i) => acc + i.calculatedWeight, 0);

    await addDoc(collection(db, 'orders'), {
      clientId: client.id,
      clientName: client.name,
      items: newOrder.items,
      totalValue,
      totalWeight,
      status: 'Pendente',
      date: new Date().toISOString()
    });
    setShowAdd(false);
    setNewOrder({ clientId: '', items: [] });
  };

  const handleDeleteOrder = async (id: string) => {
    await deleteDoc(doc(db, 'orders', id));
    if (selectedOrder?.id === id) setSelectedOrder(null);
  };

  const handleDeliver = async (orderId: string) => {
    const readyOPs = production.filter(p => p.orderId === orderId && p.status === 'Finalizado');
    
    if (readyOPs.length === 0) {
      return alert("Nenhum item pronto para entrega.");
    }
    
    for (const op of readyOPs) {
      await updateDoc(doc(db, 'production', op.id), { status: 'Entregue' });
    }
    
    const orderOPs = production.filter(p => p.orderId === orderId);
    const allDelivered = orderOPs.every(p => p.status === 'Entregue' || readyOPs.some(rop => rop.id === p.id));
    
    if (allDelivered) {
      await updateDoc(doc(db, 'orders', orderId), { status: 'Entregue' });
    }

    alert(`${readyOPs.length} itens entregues com sucesso!`);
    
    // Gerar Nota de Entrega
    const docPdf = new jsPDF() as any;
    const order = orders.find(o => o.id === orderId);
    
    docPdf.setFontSize(18);
    docPdf.text("NOTA DE ENTREGA", 105, 20, { align: "center" });
    docPdf.setFontSize(12);
    docPdf.text(`Cliente: ${order?.clientName}`, 20, 40);
    docPdf.text(`Data: ${new Date().toLocaleDateString('pt-BR')}`, 20, 50);
    
    const tableData = readyOPs.map((item: any) => [
      item.productName,
      item.finishedQuantity || item.quantity,
      'un'
    ]);
    
    (docPdf as any).autoTable({
      startY: 60,
      head: [['Produto', 'Quantidade', 'Unidade']],
      body: tableData,
    });
    
    docPdf.save(`Nota_Entrega_${orderId}_${Date.now()}.pdf`);
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    await setDoc(doc(db, 'products', newProduct.id), { ...newProduct, density: 0.92 });
    setShowAddProduct(false);
    setNewProduct({ id: '', name: '', type: 'Sacola', width: 0, height: 0, micra: 0, color: '', materialMix: [] });
  };

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDoc(collection(db, 'clients'), newClient);
    setShowAddClient(false);
    setNewClient({ name: '', cnpj: '', address: '', phone: '' });
  };

  const handleImportPDF = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    console.log("File selected for import:", file?.name);
    if (!file) return;

    setIsImporting(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      console.log("Sending PDF to server...");
      const res = await fetch('/api/import-pdf', {
        method: 'POST',
        body: formData
      });

      console.log("Server response status:", res.status);
      if (res.ok) {
        const data = await res.json();
        console.log("Import data received:", data);
        setImportPreview(data);
        setShowImportPreview(true);
      } else {
        const errorText = await res.text();
        console.error("Server error during import:", errorText);
        alert(`Erro ao importar PDF: ${errorText}`);
      }
    } catch (error) {
      console.error("Fetch error during import:", error);
      alert("Erro na conexão com o servidor. Verifique se o servidor está rodando.");
    } finally {
      setIsImporting(false);
      // Reset input
      e.target.value = '';
    }
  };

  const updateImportPreview = (field: string, value: any, path?: string) => {
    setImportPreview((prev: any) => {
      if (!prev) return prev;
      const next = { ...prev };
      if (path === 'cliente') {
        next.cliente = { ...next.cliente, [field]: value };
      } else {
        next[field] = value;
      }
      return next;
    });
  };

  const updateImportItem = (index: number, field: string, value: any) => {
    setImportPreview((prev: any) => {
      if (!prev) return prev;
      const next = { ...prev };
      const nextItems = [...next.itens];
      nextItems[index] = { ...nextItems[index], [field]: value };
      
      if (field === 'quantidade' || field === 'precoUnitario') {
        const qty = parseFloat(nextItems[index].quantidade) || 0;
        const price = parseFloat(nextItems[index].precoUnitario) || 0;
        nextItems[index].subtotal = qty * price;
      }
      
      next.itens = nextItems;
      next.totalPedido = nextItems.reduce((acc: number, it: any) => acc + (it.subtotal || 0), 0);
      return next;
    });
  };

  const removeImportItem = (index: number) => {
    setImportPreview((prev: any) => {
      if (!prev) return prev;
      const next = { ...prev };
      const nextItems = next.itens.filter((_: any, i: number) => i !== index);
      next.itens = nextItems;
      next.totalPedido = nextItems.reduce((acc: number, it: any) => acc + (it.subtotal || 0), 0);
      return next;
    });
  };

  const addImportItem = () => {
    setImportPreview((prev: any) => {
      if (!prev) return prev;
      const next = { ...prev };
      const newItem = {
        codigo: "",
        nome: "Novo Item",
        quantidade: 1,
        precoUnitario: 0,
        subtotal: 0
      };
      next.itens = [...next.itens, newItem];
      return next;
    });
  };

  const confirmImport = async () => {
    if (!importPreview) return;

    // 1. Check if client exists, if not, create it
    let client = clients.find(c => c.cnpj === importPreview.cliente.cnpj || c.name === importPreview.cliente.razaoSocial);
    
    if (!client) {
      const newClientData = {
        name: importPreview.cliente.razaoSocial || importPreview.cliente.nomeFantasia,
        cnpj: importPreview.cliente.cnpj,
        address: `${importPreview.cliente.endereco}, ${importPreview.cliente.cidade} - CEP: ${importPreview.cliente.cep}`,
        phone: importPreview.cliente.telefone,
        email: importPreview.cliente.email
      };
      
      const docRef = await addDoc(collection(db, 'clients'), newClientData);
      client = { id: docRef.id, ...newClientData };
    }

    // 2. Prepare order items
    // We need to map imported items to our products. 
    // If a product doesn't exist, we might need to create it or just use the name.
    // In this ERP, products have specific IDs.
    
    const orderItems: OrderItem[] = [];
    
    for (const item of importPreview.itens) {
      let product = products.find(p => p.id === item.codigo);
      
      if (!product) {
        // Create a basic product if it doesn't exist
        const newProductData = {
          id: item.codigo || `PRD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          name: item.nome,
          type: 'Sacola', // Default
          width: 0, height: 0, micra: 0, color: '', weightPerThousand: 0, extrusion: '', cutting: '', materialMix: []
        };
        
        await setDoc(doc(db, 'products', newProductData.id), newProductData);
        product = newProductData;
      }

      const weight = calculateWeight(product!, item.quantidade);
      orderItems.push({
        productId: product!.id,
        productName: product!.name,
        quantity: item.quantity || item.quantidade,
        unitPrice: item.precoUnitario || item.unitPrice,
        calculatedWeight: typeof weight === 'number' && !isNaN(weight) ? Number(weight.toFixed(2)) : 0
      });
    }

    // 3. Create the order
    const totalValue = orderItems.reduce((acc, i) => acc + (i.quantity * i.unitPrice), 0);
    const totalWeight = orderItems.reduce((acc, i) => acc + i.calculatedWeight, 0);

    await addDoc(collection(db, 'orders'), {
      clientId: client!.id,
      clientName: client!.name,
      items: orderItems,
      totalValue,
      totalWeight,
      status: 'Pendente',
      date: new Date().toISOString()
    });

    setShowImportPreview(false);
    setShowAdd(false);
    alert("Pedido importado com sucesso!");
  };

  const downloadOPs = (orderId: string) => {
    const orderOPs = production.filter(p => p.orderId === orderId);
    if (orderOPs.length === 0) return alert('Nenhuma OP encontrada para este pedido.');

    orderOPs.forEach((op) => {
      const doc = new jsPDF() as any;
      const product = products.find(p => p.id === op.productId);
      
      // Page setup
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 10;
      const contentWidth = pageWidth - (margin * 2);
      
      // Header Box
      doc.setDrawColor(0);
      doc.setLineWidth(0.5);
      doc.rect(margin, margin, contentWidth, 20);
      doc.setFontSize(16);
      doc.setFont("helvetica", "bold");
      doc.text("ORDEM DE PRODUÇÃO (OP)", pageWidth / 2, margin + 12, { align: "center" });
      
      // Logo Placeholder
      doc.setFontSize(14);
      doc.text("SOUPLASTIC", margin + 5, margin + 12);
      
      let y = margin + 20;
      
      // Info Grid 1
      doc.rect(margin, y, contentWidth, 15);
      doc.setFontSize(10);
      doc.text(`Cliente: ${op.client}`, margin + 2, y + 6);
      doc.text(`Data: ${new Date().toLocaleDateString('pt-BR')}`, margin + contentWidth - 40, y + 6);
      doc.line(margin + (contentWidth * 0.7), y, margin + (contentWidth * 0.7), y + 15);
      
      y += 15;
      doc.rect(margin, y, contentWidth, 15);
      doc.text(`Solicitante: VERONICA`, margin + 2, y + 6);
      doc.text(`Assi:`, margin + (contentWidth * 0.4), y + 6);
      doc.text(`PREVISAO:`, margin + (contentWidth * 0.7), y + 6);
      doc.line(margin + (contentWidth * 0.38), y, margin + (contentWidth * 0.38), y + 15);
      doc.line(margin + (contentWidth * 0.68), y, margin + (contentWidth * 0.68), y + 15);
      
      y += 15;
      // Layout / Impressão / Aprovado
      doc.setFillColor(230, 230, 230);
      doc.rect(margin, y, contentWidth, 10, 'F');
      doc.rect(margin, y, contentWidth, 10);
      doc.setFontSize(9);
      doc.text("Layout", margin + (contentWidth * 0.15), y + 7, { align: "center" });
      doc.text("Impressão", margin + (contentWidth * 0.45), y + 7, { align: "center" });
      doc.text("APROVADO C/ RELEITURA", margin + (contentWidth * 0.8), y + 7, { align: "center" });
      doc.line(margin + (contentWidth * 0.3), y, margin + (contentWidth * 0.3), y + 10);
      doc.line(margin + (contentWidth * 0.6), y, margin + (contentWidth * 0.6), y + 10);
      
      y += 10;
      // Aprovado / Negado checkboxes
      doc.rect(margin, y, contentWidth, 15);
      doc.text("APROVADO", margin + (contentWidth * 0.7), y + 6);
      doc.rect(margin + (contentWidth * 0.7) + 20, y + 2, 5, 5);
      doc.text("NEGADO", margin + (contentWidth * 0.85), y + 6);
      doc.rect(margin + (contentWidth * 0.85) + 15, y + 2, 5, 5);
      
      y += 15;
      // Observações do Pedido Header
      doc.setFillColor(200, 200, 200);
      doc.rect(margin, y, contentWidth, 8, 'F');
      doc.rect(margin, y, contentWidth, 8);
      doc.text("OBSERVAÇÕES DO PEDIDO", pageWidth / 2, y + 6, { align: "center" });
      
      y += 8;
      // Bobina Table
      const bobinaData = [
        ["BOBINA 01:", "", "", "BOBINA 05:", "", "", ""],
        ["BOBINA 02:", "", "", "BOBINA 06:", "", "", ""],
        ["BOBINA 03:", "", "", "BOBINA 07:", "", "", ""],
        ["BOBINA 04:", "", "", "BOBINA 08:", "", "", ""]
      ];
      
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['', 'KG', 'EXTRUSOR', '', 'KG', 'EXTRUSOR', 'OBSERVAÇÃO']],
        body: bobinaData,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [230, 230, 230], textColor: 0, fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 25 },
          1: { cellWidth: 15 },
          2: { cellWidth: 25 },
          3: { cellWidth: 25 },
          4: { cellWidth: 15 },
          5: { cellWidth: 25 },
          6: { cellWidth: 'auto' }
        }
      });
      
      y = (doc as any).lastAutoTable.finalY + 5;
      
      // Descrição do Pedido Header
      doc.setFillColor(200, 200, 200);
      doc.rect(margin, y, contentWidth, 8, 'F');
      doc.rect(margin, y, contentWidth, 8);
      doc.text("DESCRIÇÃO DO PEDIDO", pageWidth / 2, y + 6, { align: "center" });
      
      y += 8;
      // Descrição Grid
      doc.rect(margin, y, contentWidth, 40);
      doc.text(`Quantidade: ${op.quantity} ${product?.type || ''}`, margin + 2, y + 6);
      
      // Material Mix with Pigments
      const mixText = op.materialMix?.map(m => {
        const s = stock.find(item => item.id === m.materialId);
        return `${s?.name} (${m.percentage}%)`;
      }).join(', ') || 'HD';
      
      doc.text(`MATERIAL: ${mixText}`, margin + (contentWidth * 0.4), y + 6);
      doc.text(`Biodegradável:`, margin + (contentWidth * 0.75), y + 6);
      
      doc.line(margin, y + 10, margin + contentWidth, y + 10);
      doc.text(`Modelo: ${product?.name || ''}`, margin + 2, y + 16);
      doc.text(`Modelo:`, margin + (contentWidth * 0.65), y + 16);
      
      doc.line(margin, y + 20, margin + contentWidth, y + 20);
      doc.text(`Extrusão: ${op.extrusion || product?.extrusion || ''}`, margin + 2, y + 26);
      doc.text(`ESPESSURA: ${product?.micra || ''}`, margin + (contentWidth * 0.4), y + 26);
      doc.text(`Corte: ${op.cutting || product?.cutting || ''}`, margin + (contentWidth * 0.7), y + 26);
      
      doc.line(margin, y + 30, margin + contentWidth, y + 30);
      doc.text(`Cor da Sacola: ${product?.color || ''}`, margin + 2, y + 36);
      doc.text(`${op.targetWeight} KG`, margin + (contentWidth * 0.4), y + 36);
      doc.text(`Tipo de Solda:`, margin + (contentWidth * 0.65), y + 36);
      
      y += 40;
      doc.rect(margin, y, contentWidth, 10);
      doc.text(`COR FRENTE:`, margin + 2, y + 7);
      
      y += 10;
      doc.rect(margin, y, contentWidth, 10);
      doc.text(`SANFONA=`, margin + 2, y + 7);
      doc.text(`PUNHO=`, margin + (contentWidth * 0.3), y + 7);
      doc.text(`Boca=`, margin + (contentWidth * 0.5), y + 7);
      doc.text(`BOBINA =`, margin + (contentWidth * 0.7), y + 7);
      doc.text(`TUBULAR`, margin + (contentWidth * 0.85), y + 7);
      
      // Production Sections
      const sections = [
        { title: "Extrusão- Informar a quantidade", fields: ["Data Inicio: / /", "Extrusor :", "Data Fim: / /", "Quantidade:"] },
        { title: "Impressor- Informar a quantidade", fields: ["Data Inicio: / /", "Impressor:", "Data Fim: / /", "Quantidade:"] },
        { title: "Corte e Solda- Informar a quantidade", fields: ["Data Inicio: / /", "Operador :", "Data Fim: / /", "Quantidade:"] },
        { title: "Empacotamento- Informar a quantidade", fields: ["Data Inicio: / /", "Operador :", "Data Fim: / /", "Quantidade:"] }
      ];
      
      sections.forEach(section => {
        y += 10;
        doc.setFillColor(230, 230, 230);
        doc.rect(margin, y, contentWidth, 6, 'F');
        doc.rect(margin, y, contentWidth, 6);
        doc.text(section.title, pageWidth / 2, y + 4.5, { align: "center" });
        
        y += 6;
        doc.rect(margin, y, contentWidth, 15);
        doc.text(section.fields[0], margin + 2, y + 6);
        doc.text(section.fields[1], margin + (contentWidth * 0.3), y + 6);
        doc.text(section.fields[2], margin + 2, y + 12);
        doc.text(section.fields[3], margin + (contentWidth * 0.3), y + 12);
        doc.text("OBS:", margin + (contentWidth * 0.7), y + 9);
        doc.line(margin + (contentWidth * 0.28), y, margin + (contentWidth * 0.28), y + 15);
        doc.line(margin + (contentWidth * 0.68), y, margin + (contentWidth * 0.68), y + 15);
      });
      
      // Footer
      y += 20;
      doc.setFontSize(8);
      doc.text("* Esse documento precisar ser devolvido ao Escritorio com os campos preenchidos conforme solicitado acima.", margin, y);
      
      doc.save(`OP_${op.id}_${op.productName}.pdf`);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Pedidos</h2>
          <p className="text-slate-500 text-sm">Gerencie os pedidos e o catálogo de produtos.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowAddProduct(true)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl flex items-center gap-2 transition-colors font-bold text-sm">
            <Plus size={18} /> Novo Produto
          </button>
          <button onClick={() => setShowAdd(true)} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors font-bold text-sm shadow-lg shadow-blue-100">
            <Plus size={18} /> Novo Pedido
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {(orders || []).map(order => {
          const orderOPs = (production || []).filter(p => p.orderId === order.id);
          const totalItems = orderOPs.length;
          const readyItems = orderOPs.filter(p => p.status === 'Finalizado' || p.status === 'Entregue').length;
          const percentage = totalItems > 0 ? Math.round((readyItems / totalItems) * 100) : 0;
          
          const allReady = totalItems > 0 && readyItems === totalItems;
          
          return (
            <motion.div 
              key={order.id} 
              initial={{ opacity: 0, y: 10 }} 
              animate={{ opacity: 1, y: 0 }} 
              className={`p-6 rounded-[32px] shadow-sm border transition-all cursor-pointer group relative ${
                allReady ? 'bg-emerald-50/50 border-emerald-100 shadow-emerald-50' : 'bg-white border-slate-100 hover:shadow-md'
              }`}
              onClick={() => setSelectedOrder(order)}
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">#{order.id}</span>
                  <h4 className="font-bold text-slate-800 group-hover:text-blue-600 transition-colors">{order.clientName}</h4>
                  <p className="text-xs text-slate-400 font-medium">{new Date(order.date).toLocaleDateString('pt-BR')}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <div className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${
                    allReady ? 'bg-emerald-100 text-emerald-600' : 'bg-blue-50 text-blue-600'
                  }`}>
                    {percentage}% {allReady ? 'PRONTO' : 'CONCLUÍDO'}
                  </div>
                </div>
              </div>
              
              {/* Progress Bar */}
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-4">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${percentage}%` }}
                  className={`h-full ${allReady ? 'bg-emerald-500' : 'bg-blue-600'}`}
                />
              </div>
              
              <div className="flex justify-between items-end mt-2">
                <div>
                  <p className="text-xs font-bold text-slate-400 uppercase">Valor Total</p>
                  <p className="text-xl font-black text-slate-900">R$ {order.totalValue.toLocaleString('pt-BR')}</p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={(e) => { e.stopPropagation(); downloadOPs(order.id); }}
                    className="p-2 bg-slate-50 text-slate-400 hover:bg-blue-50 hover:text-blue-600 rounded-xl transition-all"
                    title="Baixar OPs"
                  >
                    <FileDown size={18} />
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleDeleteOrder(order.id); }}
                    className="p-2 bg-slate-50 text-slate-400 hover:bg-red-50 hover:text-red-600 rounded-xl transition-all"
                    title="Excluir Pedido"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Modal Detalhes do Pedido */}
      <AnimatePresence>
        {selectedOrder && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto" onClick={() => setSelectedOrder(null)}>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }} 
              className="bg-white rounded-3xl p-6 md:p-10 w-[95%] max-w-4xl shadow-2xl my-8 relative max-h-[90vh] overflow-y-auto"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-start mb-10">
                <div>
                  <span className="text-xs font-black text-slate-300 uppercase tracking-widest">Detalhes do Pedido #{selectedOrder.id}</span>
                  <h3 className="text-3xl font-black text-slate-800">{selectedOrder.clientName}</h3>
                  <p className="text-slate-400 font-medium">{new Date(selectedOrder.date).toLocaleString('pt-BR')}</p>
                </div>
                <button onClick={() => setSelectedOrder(null)} className="p-3 hover:bg-slate-100 rounded-full transition-colors">
                  <X size={32} className="text-slate-400" />
                </button>
              </div>

              <div className="space-y-6">
                <h5 className="font-bold text-slate-800 uppercase text-xs tracking-widest">Itens e Status de Produção</h5>
                <div className="space-y-3">
                  {(selectedOrder.items || []).map((item, idx) => {
                    const itemOP = (production || []).find(p => p.orderId === selectedOrder.id && p.productId === item.productId);
                    
                    return (
                      <div key={idx} className={`p-6 rounded-3xl border flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
                        itemOP?.status === 'Finalizado' || itemOP?.status === 'Entregue'
                          ? 'bg-emerald-50/50 border-emerald-100'
                          : 'bg-slate-50 border-slate-100'
                      }`}>
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center border border-slate-200 font-black text-slate-300">
                            {idx + 1}
                          </div>
                          <div>
                            <p className="font-bold text-slate-800">{item.productName}</p>
                            <div className="flex items-center gap-2 text-xs font-medium">
                              <span className="text-slate-500">{item.quantity} un pedido</span>
                              {itemOP?.finishedQuantity !== undefined && (
                                <span className="text-blue-600 font-bold">• {itemOP.finishedQuantity} un finalizado</span>
                              )}
                              <span className="text-slate-400">• {item.calculatedWeight}kg • R$ {item.unitPrice}/un</span>
                            </div>
                            {itemOP?.photoUrl && (
                              <div className="mt-2 flex items-center gap-2">
                                <img 
                                  src={itemOP.photoUrl} 
                                  alt="Foto do item pronto" 
                                  className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                                  referrerPolicy="no-referrer"
                                />
                                <span className="text-[10px] font-bold text-green-600 uppercase">Foto capturada</span>
                              </div>
                            )}
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-3">
                          {itemOP && itemOP.status !== 'Entregue' && itemOP.status !== 'Finalizado' ? (
                            <button 
                              onClick={() => onAdvanceOP(itemOP)}
                              className="flex items-center gap-2 px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest transition-all shadow-lg hover:scale-105 active:scale-95 bg-blue-600 text-white shadow-blue-200"
                            >
                              <Camera size={18} /> Dar Baixa
                            </button>
                          ) : (itemOP?.status === 'Finalizado' || itemOP?.status === 'Entregue') ? (
                            <div className={`flex items-center gap-2 px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest border-2 ${
                              itemOP.status === 'Entregue' ? 'bg-emerald-100 text-emerald-600 border-emerald-200' : 'bg-green-50 text-green-600 border-green-100'
                            }`}>
                              <CheckCircle2 size={18} /> {itemOP.status === 'Entregue' ? 'Entregue' : 'Finalizado'}
                            </div>
                          ) : (
                            <div className="px-6 py-3 bg-slate-200 text-slate-500 rounded-2xl text-xs font-black uppercase">
                              Aguardando
                            </div>
                          )}

                          {itemOP && (
                            <button 
                              onClick={() => setViewingOP(itemOP)}
                              className="p-3 bg-white text-slate-400 hover:text-blue-600 rounded-2xl border border-slate-200 transition-all shadow-sm"
                              title="Visualizar OP"
                            >
                              <Eye size={20} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex gap-6">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase">Total</p>
                      <p className="text-xl font-black text-slate-900">R$ {selectedOrder.totalValue.toLocaleString('pt-BR')}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase">Peso</p>
                      <p className="text-xl font-black text-slate-900">{(selectedOrder.totalWeight || 0).toFixed(2)} kg</p>
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap gap-2">
                    <button 
                      onClick={() => handleDeliver(selectedOrder.id)}
                      className="flex items-center gap-2 bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-100"
                    >
                      <Truck size={18} /> Entregar
                    </button>
                    <button 
                      onClick={() => downloadOPs(selectedOrder.id)}
                      className="flex items-center gap-2 bg-slate-900 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-slate-800 transition-all"
                    >
                      <FileDown size={18} /> OPs
                    </button>
                    <button 
                      onClick={() => handleDeleteOrder(selectedOrder.id)}
                      className="flex items-center gap-2 bg-red-50 text-red-600 px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-red-100 transition-all"
                    >
                      <Trash2 size={18} /> Excluir
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Novo Pedido */}
      <AnimatePresence>
        {showAdd && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 overflow-y-auto" onClick={() => setShowAdd(false)}>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }} 
              className="bg-white rounded-3xl p-6 md:p-10 w-[95%] max-w-5xl shadow-2xl my-8 relative max-h-[90vh] overflow-y-auto"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-10">
                <div className="flex items-center gap-6">
                  <div>
                    <h3 className="text-3xl font-black text-slate-800">Lançar Novo Pedido</h3>
                    <p className="text-slate-400 font-medium">Preencha os dados do cliente e adicione os itens.</p>
                  </div>
                  <div className="h-12 w-px bg-slate-100 hidden md:block"></div>
                  <label className="relative cursor-pointer group">
                    <input 
                      type="file" 
                      accept=".pdf" 
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" 
                      onChange={handleImportPDF}
                      disabled={isImporting}
                    />
                    <div className="flex items-center gap-2 bg-emerald-50 text-emerald-600 px-4 py-3 rounded-2xl font-bold hover:bg-emerald-100 transition-all border border-emerald-100">
                      {isImporting ? (
                        <>
                          <Loader2 size={20} className="animate-spin" />
                          <span>Processando...</span>
                        </>
                      ) : (
                        <>
                          <FileUp size={20} />
                          <span>Importar PDF</span>
                        </>
                      )}
                    </div>
                  </label>
                </div>
                <button onClick={() => setShowAdd(false)} className="p-3 hover:bg-slate-100 rounded-full transition-colors">
                  <X size={32} className="text-slate-400" />
                </button>
              </div>
              
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-1 space-y-6">
                  <div className="relative">
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">Cliente</label>
                      <button 
                        onClick={() => setShowAddClient(true)}
                        className="text-[10px] bg-blue-100 text-blue-600 px-2 py-1 rounded-lg font-bold hover:bg-blue-200 transition-all"
                      >
                        + Novo Cliente
                      </button>
                    </div>
                    <div className="relative">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                      <input 
                        type="text"
                        placeholder="Pesquisar cliente..."
                        className="w-full pl-11 p-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-blue-500"
                        value={clientSearch}
                        onChange={e => {
                          setClientSearch(e.target.value);
                          setShowClientResults(true);
                        }}
                        onFocus={() => setShowClientResults(true)}
                      />
                      {showClientResults && clientSearch && (
                        <div className="absolute z-10 w-full mt-2 bg-white border border-slate-200 rounded-2xl shadow-xl max-h-60 overflow-y-auto">
                          {clients.filter(c => c.name.toLowerCase().includes(clientSearch.toLowerCase())).map(c => (
                            <div 
                              key={c.id}
                              className="p-4 hover:bg-blue-50 cursor-pointer border-b border-slate-50 last:border-0"
                              onClick={() => {
                                setNewOrder({...newOrder, clientId: c.id});
                                setClientSearch(c.name);
                                setShowClientResults(false);
                              }}
                            >
                              <p className="font-bold text-slate-800">{c.name}</p>
                              <p className="text-xs text-slate-400">{c.cnpj}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-6 bg-blue-50 rounded-3xl border border-blue-100 relative">
                    <div className="flex justify-between items-center mb-4">
                      <h5 className="font-bold text-blue-900">Adicionar Item</h5>
                      <button 
                        onClick={() => setShowAddProduct(true)}
                        className="text-[10px] bg-blue-600 text-white px-2 py-1 rounded-lg font-bold hover:bg-blue-700 transition-all"
                      >
                        + Novo Produto
                      </button>
                    </div>
                    <div className="space-y-4">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-400" size={16} />
                        <input 
                          type="text"
                          placeholder="Pesquisar produto..."
                          className="w-full pl-10 p-3 bg-white border border-blue-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                          value={productSearch}
                          onChange={e => {
                            setProductSearch(e.target.value);
                            setShowProductResults(true);
                          }}
                          onFocus={() => setShowProductResults(true)}
                        />
                        {showProductResults && productSearch && (
                          <div className="absolute z-10 w-full mt-2 bg-white border border-blue-200 rounded-xl shadow-xl max-h-48 overflow-y-auto">
                            {products.filter(p => p.name.toLowerCase().includes(productSearch.toLowerCase()) || p.id.toLowerCase().includes(productSearch.toLowerCase())).map(p => (
                              <div 
                                key={p.id}
                                className="p-3 hover:bg-blue-50 cursor-pointer border-b border-blue-50 last:border-0"
                                onClick={() => {
                                  setNewItem({...newItem, productId: p.id, unitPrice: 0}); // Preço pode ser carregado se existir no produto
                                  setProductSearch(`${p.id} - ${p.name}`);
                                  setShowProductResults(false);
                                }}
                              >
                                <p className="font-bold text-slate-800 text-sm">{p.id} - {p.name}</p>
                                <p className="text-[10px] text-slate-400">{p.type} | {p.width}x{p.height}x{p.micra}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-blue-400 uppercase mb-1 ml-1">Qtd</label>
                          <input type="number" placeholder="0" className="w-full p-3 bg-white border border-blue-200 rounded-xl text-sm" value={newItem.quantity || ''} onChange={e => setNewItem({...newItem, quantity: Number(e.target.value)})} />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-blue-400 uppercase mb-1 ml-1">Preço Unit.</label>
                          <input type="number" placeholder="0.00" className="w-full p-3 bg-white border border-blue-200 rounded-xl text-sm" value={newItem.unitPrice || ''} onChange={e => setNewItem({...newItem, unitPrice: Number(e.target.value)})} />
                        </div>
                      </div>
                      <button 
                        onClick={handleAddItem} 
                        disabled={!newItem.productId || !newItem.quantity}
                        className="w-full bg-blue-600 text-white p-3 rounded-xl font-bold text-sm hover:bg-blue-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Adicionar ao Carrinho
                      </button>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-2 tracking-wider">Itens do Pedido</label>
                  <div className="bg-slate-50 rounded-3xl p-6 min-h-[300px] border border-slate-100">
                    {newOrder.items.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-2">
                        <ShoppingCart size={48} strokeWidth={1} />
                        <p className="text-sm italic">Nenhum item adicionado ainda.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {newOrder.items.map((item, idx) => (
                          <div key={idx} className="bg-white p-4 rounded-2xl shadow-sm flex justify-between items-center border border-slate-100">
                            <div>
                              <p className="font-bold text-slate-800">{item.productName}</p>
                              <p className="text-xs text-slate-500">{item.quantity} un • {item.calculatedWeight}kg • R$ {item.unitPrice}/un</p>
                            </div>
                            <button onClick={() => setNewOrder(prev => ({...prev, items: prev.items.filter((_, i) => i !== idx)}))} className="text-red-400 hover:text-red-600 p-2">
                              <Trash2 size={18} />
                            </button>
                          </div>
                        ))}
                          <div className="pt-6 border-t border-slate-200 mt-6 flex justify-between items-center">
                            <div>
                              <p className="text-xs font-bold text-slate-400 uppercase">Total Estimado</p>
                              <p className="text-3xl font-black text-slate-900">R$ {newOrder.items.reduce((acc, i) => acc + (i.quantity * i.unitPrice), 0).toLocaleString('pt-BR')}</p>
                            </div>
                            <div className="flex gap-3">
                              <button 
                                onClick={() => setShowAdd(false)}
                                className="px-8 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                              >
                                Cancelar
                              </button>
                              <button 
                                onClick={handleAddOrder} 
                                disabled={newOrder.items.length === 0 || !newOrder.clientId}
                                className="bg-green-600 text-white px-8 py-4 rounded-2xl font-bold hover:bg-green-700 transition-all shadow-lg shadow-green-100 disabled:opacity-50"
                              >
                                Fechar Pedido e Gerar OPs
                              </button>
                            </div>
                          </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Preview de Importação */}
      <AnimatePresence>
        {showImportPreview && importPreview && (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-4 z-[60]">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }} 
              className="bg-white rounded-[40px] p-8 md:p-12 w-[95%] max-w-4xl shadow-2xl relative max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-8">
                <div>
                  <h3 className="text-3xl font-black text-slate-800">Confirmar Importação</h3>
                  <p className="text-slate-400 font-medium">Verifique se os dados extraídos do PDF estão corretos.</p>
                </div>
                <button onClick={() => setShowImportPreview(false)} className="p-3 hover:bg-slate-100 rounded-full transition-colors">
                  <X size={32} className="text-slate-400" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                <div className="p-6 bg-slate-50 rounded-3xl border border-slate-100">
                  <h4 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4">Dados do Cliente (Editável)</h4>
                  <div className="space-y-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase ml-2">Razão Social</label>
                      <input 
                        type="text"
                        value={importPreview.cliente.razaoSocial}
                        onChange={(e) => updateImportPreview('razaoSocial', e.target.value, 'cliente')}
                        className="w-full p-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 uppercase ml-2">CNPJ</label>
                        <input 
                          type="text"
                          value={importPreview.cliente.cnpj}
                          onChange={(e) => updateImportPreview('cnpj', e.target.value, 'cliente')}
                          className="w-full p-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 uppercase ml-2">E-mail</label>
                        <input 
                          type="text"
                          value={importPreview.cliente.email}
                          onChange={(e) => updateImportPreview('email', e.target.value, 'cliente')}
                          className="w-full p-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase ml-2">Endereço / Cidade</label>
                      <input 
                        type="text"
                        value={`${importPreview.cliente.endereco}${importPreview.cliente.cidade ? ', ' + importPreview.cliente.cidade : ''}`}
                        onChange={(e) => updateImportPreview('endereco', e.target.value, 'cliente')}
                        className="w-full p-3 bg-white border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
                <div className="p-6 bg-blue-50 rounded-3xl border border-blue-100">
                  <h4 className="text-xs font-black text-blue-400 uppercase tracking-widest mb-4">Resumo do Pedido</h4>
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-bold text-blue-400 uppercase ml-2">Número Pedido</label>
                        <input 
                          type="text"
                          value={importPreview.numeroPedido}
                          onChange={(e) => updateImportPreview('numeroPedido', e.target.value)}
                          className="w-full p-3 bg-white border border-blue-200 rounded-2xl text-sm font-bold text-blue-800 focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-blue-400 uppercase ml-2">Data</label>
                        <input 
                          type="date"
                          value={importPreview.dataPedido.split('T')[0]}
                          onChange={(e) => updateImportPreview('dataPedido', new Date(e.target.value).toISOString())}
                          className="w-full p-3 bg-white border border-blue-200 rounded-2xl text-sm font-bold text-blue-800 focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                    </div>
                    <div className="pt-4 border-t border-blue-100">
                      <p className="text-xs font-black text-blue-400 uppercase tracking-widest mb-1">Valor Total</p>
                      <p className="text-3xl font-black text-blue-900">R$ {importPreview.totalPedido?.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-slate-100 overflow-hidden mb-8">
                <table className="w-full text-left">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="p-4 text-xs font-black text-slate-400 uppercase">Cód / Produto</th>
                      <th className="p-4 text-xs font-black text-slate-400 uppercase text-center w-24">Qtd</th>
                      <th className="p-4 text-xs font-black text-slate-400 uppercase text-right w-32">Unitário</th>
                      <th className="p-4 text-xs font-black text-slate-400 uppercase text-right w-32">Subtotal</th>
                      <th className="p-4 w-16"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {importPreview.itens.map((item: any, idx: number) => (
                      <tr key={idx}>
                        <td className="p-4">
                          <input 
                            type="text"
                            value={item.nome}
                            onChange={(e) => updateImportItem(idx, 'nome', e.target.value)}
                            className="w-full p-2 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-blue-500 outline-none font-bold text-slate-800 text-sm"
                          />
                          <input 
                            type="text"
                            value={item.codigo}
                            onChange={(e) => updateImportItem(idx, 'codigo', e.target.value)}
                            className="w-full p-1 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-blue-500 outline-none text-[10px] text-slate-400"
                            placeholder="Código"
                          />
                        </td>
                        <td className="p-4 text-center">
                          <input 
                            type="number"
                            value={item.quantidade}
                            onChange={(e) => updateImportItem(idx, 'quantidade', e.target.value)}
                            className="w-full p-2 bg-slate-50 rounded-xl text-center font-bold text-slate-600 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <span className="text-xs text-slate-400">R$</span>
                            <input 
                              type="number"
                              step="0.01"
                              value={item.precoUnitario}
                              onChange={(e) => updateImportItem(idx, 'precoUnitario', e.target.value)}
                              className="w-20 p-2 bg-slate-50 rounded-xl text-right font-mono text-slate-600 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </td>
                        <td className="p-4 text-right font-bold text-slate-800">
                          R$ {item.subtotal?.toFixed(2)}
                        </td>
                        <td className="p-4 text-center">
                          <button 
                            onClick={() => removeImportItem(idx)}
                            className="p-2 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-all"
                          >
                            <Trash2 size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-center mb-8">
                <button 
                  onClick={addImportItem}
                  className="flex items-center gap-2 px-6 py-3 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-blue-50 hover:text-blue-600 transition-all border border-dashed border-slate-300 hover:border-blue-200"
                >
                  <Plus size={20} /> Adicionar Item Manualmente
                </button>
              </div>

              <div className="flex gap-4">
                <button 
                  onClick={() => setShowImportPreview(false)}
                  className="flex-1 p-5 bg-slate-100 text-slate-600 rounded-3xl font-bold hover:bg-slate-200 transition-all"
                >
                  Cancelar
                </button>
                <button 
                  onClick={confirmImport}
                  className="flex-[2] bg-blue-600 text-white p-5 rounded-3xl font-black text-lg hover:bg-blue-700 transition-all shadow-xl shadow-blue-100 flex items-center justify-center gap-3"
                >
                  <CheckCircle2 size={24} /> Confirmar e Salvar Pedido
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Novo Cliente */}
      <AnimatePresence>
        {showAddClient && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[70]" onClick={() => setShowAddClient(false)}>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }} 
              className="bg-white rounded-3xl p-6 md:p-8 w-[95%] max-w-md shadow-2xl max-h-[90vh] overflow-y-auto relative"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-8">
                <h3 className="text-2xl font-bold text-slate-800">Cadastrar Cliente</h3>
                <button onClick={() => setShowAddClient(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X size={24} className="text-slate-400" />
                </button>
              </div>
              <form onSubmit={handleAddClient} className="space-y-4">
                <input placeholder="Razão Social / Nome" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newClient.name} onChange={e => setNewClient({...newClient, name: e.target.value})} required />
                <input placeholder="CNPJ" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newClient.cnpj} onChange={e => setNewClient({...newClient, cnpj: e.target.value})} required />
                <input placeholder="Endereço" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newClient.address} onChange={e => setNewClient({...newClient, address: e.target.value})} required />
                <input placeholder="Telefone" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newClient.phone} onChange={e => setNewClient({...newClient, phone: e.target.value})} required />
                <button type="submit" className="w-full bg-blue-600 text-white p-4 rounded-xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-100 mt-4">
                  Salvar Cliente
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Novo Produto */}
      <AnimatePresence>
        {showAddProduct && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[60]" onClick={() => setShowAddProduct(false)}>
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }} 
              className="bg-white rounded-3xl p-6 md:p-8 w-[95%] max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto relative"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-8">
                <h3 className="text-2xl font-bold text-slate-800">Cadastrar Produto</h3>
                <button onClick={() => setShowAddProduct(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X size={24} className="text-slate-400" />
                </button>
              </div>
              <form onSubmit={handleAddProduct} className="space-y-4">
                <div className="grid grid-cols-1 gap-4">
                  <input placeholder="Nome do Produto" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.name} onChange={e => setNewProduct({...newProduct, name: e.target.value})} required />
                </div>
                <select className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.type} onChange={e => setNewProduct({...newProduct, type: e.target.value as any})}>
                  <option>Sacola</option>
                  <option>Saco</option>
                  <option>Envelope</option>
                  <option>Bobina</option>
                </select>
                <div className="grid grid-cols-3 gap-3">
                  <input type="number" placeholder="Larg (cm)" className="p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.width || ''} onChange={e => setNewProduct({...newProduct, width: Number(e.target.value)})} required />
                  <input type="number" placeholder="Alt (cm)" className="p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.height || ''} onChange={e => setNewProduct({...newProduct, height: Number(e.target.value)})} required />
                  <input type="number" placeholder="Micra" className="p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.micra || ''} onChange={e => setNewProduct({...newProduct, micra: Number(e.target.value)})} required />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <select className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.color} onChange={e => setNewProduct({...newProduct, color: e.target.value})} required>
                    <option value="">Selecione a Cor</option>
                    <option value="Branco">Branco</option>
                    <option value="Preto">Preto</option>
                    <option value="Tiffany">Tiffany</option>
                    <option value="Rosa BB">Rosa BB</option>
                    <option value="Rosa Escuro">Rosa Escuro</option>
                    <option value="Pink Neon">Pink Neon</option>
                    <option value="Prata">Prata</option>
                    <option value="Vermelho">Vermelho</option>
                    <option value="Amarelo">Amarelo</option>
                    <option value="Lilas">Lilas</option>
                    <option value="Transparente">Transparente</option>
                    <option value="Azul">Azul</option>
                    <option value="Verde">Verde</option>
                    <option value="Laranja">Laranja</option>
                  </select>
                  <input type="number" step="0.001" placeholder="Peso (kg/milheiro)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.weightPerThousand || ''} onChange={e => setNewProduct({...newProduct, weightPerThousand: Number(e.target.value)})} required />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <input placeholder="Extrusão (ex: 40)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.extrusion} onChange={e => setNewProduct({...newProduct, extrusion: e.target.value})} />
                  <input placeholder="Corte (ex: Lateral)" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newProduct.cutting} onChange={e => setNewProduct({...newProduct, cutting: e.target.value})} />
                </div>
                
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200">
                  <p className="text-xs font-bold text-slate-400 uppercase mb-3">Composição de Materiais e Pigmentos (%)</p>
                  <div className="space-y-2">
                    {stock.filter(s => s.category === 'Matéria Prima' || s.category === 'Pigmento').map(s => (
                      <div key={s.id} className="flex items-center justify-between gap-4">
                        <span className="text-sm text-slate-600 flex-1">{s.name} <span className="text-[10px] text-slate-400 uppercase">({s.category})</span></span>
                        <input 
                          type="number" 
                          placeholder="%" 
                          className="w-20 p-2 bg-white border border-slate-200 rounded-lg text-sm"
                          value={newProduct.materialMix.find(m => m.materialId === s.id)?.percentage || ''}
                          onChange={e => {
                            const val = Number(e.target.value);
                            const existing = newProduct.materialMix.filter(m => m.materialId !== s.id);
                            if (val > 0) {
                              setNewProduct({...newProduct, materialMix: [...existing, { materialId: s.id, percentage: val }]});
                            } else {
                              setNewProduct({...newProduct, materialMix: existing});
                            }
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <button type="submit" className="w-full bg-blue-600 text-white p-4 rounded-xl font-bold">Salvar no Catálogo</button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Visualização de OP */}
      <AnimatePresence>
        {viewingOP && (
          <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex flex-col items-center justify-end sm:justify-center p-0 sm:p-4 z-[9999]" onClick={() => setViewingOP(null)}>
            <motion.div 
              initial={{ y: "100%", opacity: 0 }} 
              animate={{ y: 0, opacity: 1 }} 
              exit={{ y: "100%", opacity: 0 }} 
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-5xl shadow-2xl relative overflow-hidden flex flex-col max-h-[95vh] sm:max-h-[90vh]"
              onClick={e => e.stopPropagation()}
            >
              {/* Handle visual para mobile */}
              <div className="sm:hidden w-full flex justify-center pt-3 pb-1 bg-slate-100">
                <div className="w-12 h-1.5 bg-slate-300 rounded-full"></div>
              </div>

              <div className="p-4 bg-slate-100 border-b border-slate-200 flex flex-wrap gap-3 justify-between items-center sticky top-0 z-10">
                <div className="flex items-center gap-3">
                  <div className="bg-blue-600 p-2 rounded-lg text-white">
                    <FileText size={20} />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-800 uppercase tracking-tighter text-sm sm:text-base">Ordem de Produção</h3>
                    <p className="text-[10px] text-slate-500 font-bold uppercase">{viewingOP.id} • {viewingOP.client}</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-2 ml-auto">
                  <button 
                    onClick={() => {
                      // Tentar imprimir a área específica ou baixar o PDF
                      downloadOPs(viewingOP.orderId);
                    }}
                    className="flex items-center gap-2 bg-blue-600 text-white px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm hover:bg-blue-700 transition-all shadow-lg shadow-blue-200"
                  >
                    <Printer size={18} /> <span className="hidden xs:inline">Imprimir / Baixar</span>
                  </button>
                  <button 
                    onClick={() => setViewingOP(null)} 
                    className="flex items-center gap-2 bg-white border-2 border-slate-200 text-slate-600 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm hover:bg-slate-50 transition-all"
                  >
                    <X size={20} /> <span className="hidden xs:inline">Fechar</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-10 bg-slate-50/50">
                <div className="bg-white shadow-xl border border-slate-200 mx-auto max-w-[800px] p-4 sm:p-8 font-mono text-[9px] sm:text-[10px] text-slate-900 leading-tight print:shadow-none print:border-none">
                  {/* Header Style Excel */}
                  <div className="border-2 border-slate-900">
                    <div className="flex border-b-2 border-slate-900 h-16">
                      <div className="w-1/4 border-r-2 border-slate-900 flex items-center justify-center font-black text-lg">SOUPLASTIC</div>
                      <div className="w-1/2 border-r-2 border-slate-900 flex items-center justify-center font-black text-base sm:text-xl text-center">ORDEM DE PRODUÇÃO (OP)</div>
                      <div className="w-1/4 flex flex-col">
                        <div className="h-1/2 border-b-2 border-slate-900 flex items-center px-2 font-bold">Data: {new Date(viewingOP.createdAt).toLocaleDateString('pt-BR')}</div>
                        <div className="h-1/2 flex items-center px-2 font-bold bg-slate-100 text-blue-600">OP: {viewingOP.id}</div>
                      </div>
                    </div>

                    <div className="flex border-b-2 border-slate-900 h-10">
                      <div className="w-2/3 border-r-2 border-slate-900 flex items-center px-2 overflow-hidden whitespace-nowrap text-ellipsis">
                        <span className="font-bold mr-2">CLIENTE:</span> {viewingOP.client}
                      </div>
                      <div className="w-1/3 flex items-center px-2">
                        <span className="font-bold mr-2">PEDIDO:</span> #{viewingOP.orderId}
                      </div>
                    </div>

                    <div className="flex border-b-2 border-slate-900 h-10">
                      <div className="w-1/3 border-r-2 border-slate-900 flex items-center px-2">
                        <span className="font-bold mr-2">SOLICITANTE:</span> VERONICA
                      </div>
                      <div className="w-1/3 border-r-2 border-slate-900 flex items-center px-2">
                        <span className="font-bold mr-2">ASSI:</span> ________________
                      </div>
                      <div className="w-1/3 flex items-center px-2">
                        <span className="font-bold mr-2">PREVISÃO:</span> ___/___/___
                      </div>
                    </div>

                    {/* Layout / Impressão Section */}
                    <div className="flex border-b-2 border-slate-900 h-8 bg-slate-100 font-bold">
                      <div className="w-1/3 border-r-2 border-slate-900 flex items-center justify-center">LAYOUT</div>
                      <div className="w-1/3 border-r-2 border-slate-900 flex items-center justify-center">IMPRESSÃO</div>
                      <div className="w-1/3 flex items-center justify-center">APROVADO C/ RELEITURA</div>
                    </div>
                    <div className="flex border-b-2 border-slate-900 h-12">
                      <div className="w-1/3 border-r-2 border-slate-900 flex items-center justify-center">
                        <div className="flex gap-4">
                          <div className="flex items-center gap-1"><div className="w-4 h-4 border border-slate-900"></div> OK</div>
                          <div className="flex items-center gap-1"><div className="w-4 h-4 border border-slate-900"></div> NÃO</div>
                        </div>
                      </div>
                      <div className="w-1/3 border-r-2 border-slate-900 flex items-center justify-center">
                        <div className="flex gap-4">
                          <div className="flex items-center gap-1"><div className="w-4 h-4 border border-slate-900"></div> OK</div>
                          <div className="flex items-center gap-1"><div className="w-4 h-4 border border-slate-900"></div> NÃO</div>
                        </div>
                      </div>
                      <div className="w-1/3 flex items-center justify-center">
                        <div className="flex gap-4">
                          <div className="flex items-center gap-1"><span className="font-bold">APROVADO</span> <div className="w-4 h-4 border border-slate-900"></div></div>
                          <div className="flex items-center gap-1"><span className="font-bold">NEGADO</span> <div className="w-4 h-4 border border-slate-900"></div></div>
                        </div>
                      </div>
                    </div>

                    {/* Bobinas Table */}
                    <div className="bg-slate-200 text-center font-bold py-1 border-b-2 border-slate-900 uppercase tracking-widest">Observações do Pedido</div>
                    <div className="grid grid-cols-7 border-b-2 border-slate-900 font-bold bg-slate-50">
                      <div className="border-r border-slate-900 px-1 py-1">BOBINA</div>
                      <div className="border-r border-slate-900 px-1 py-1">KG</div>
                      <div className="border-r border-slate-900 px-1 py-1">EXTRUSOR</div>
                      <div className="border-r border-slate-900 px-1 py-1">BOBINA</div>
                      <div className="border-r border-slate-900 px-1 py-1">KG</div>
                      <div className="border-r border-slate-900 px-1 py-1">EXTRUSOR</div>
                      <div className="px-1 py-1">OBSERVAÇÃO</div>
                    </div>
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} className="grid grid-cols-7 border-b border-slate-400 h-6">
                        <div className="border-r border-slate-900 px-1 flex items-center font-bold">BOBINA 0{i}:</div>
                        <div className="border-r border-slate-900"></div>
                        <div className="border-r border-slate-900"></div>
                        <div className="border-r border-slate-900 px-1 flex items-center font-bold">BOBINA 0{i+4}:</div>
                        <div className="border-r border-slate-900"></div>
                        <div className="border-r border-slate-900"></div>
                        <div></div>
                      </div>
                    ))}

                    {/* Descrição do Pedido */}
                    <div className="bg-slate-200 text-center font-bold py-1 border-y-2 border-slate-900 uppercase tracking-widest">Descrição do Pedido</div>
                    <div className="p-4 space-y-4 text-[11px] sm:text-[12px]">
                      <div className="flex flex-wrap justify-between border-b border-slate-200 pb-2 gap-2">
                        <div><span className="font-bold">QUANTIDADE:</span> {viewingOP.quantity} {viewingOP.productType}</div>
                        <div><span className="font-bold">MATERIAL:</span> {viewingOP.materialMix?.map(m => {
                          const s = stock.find(item => item.id === m.materialId);
                          return `${s?.name} (${m.percentage}%)`;
                        }).join(', ') || 'HD'}</div>
                        <div><span className="font-bold">BIODEGRADÁVEL:</span> ( ) SIM ( ) NÃO</div>
                      </div>
                      <div className="flex flex-wrap justify-between border-b border-slate-200 pb-2 gap-2">
                        <div><span className="font-bold">MODELO:</span> {viewingOP.productName}</div>
                        <div><span className="font-bold">ESPESSURA:</span> {products.find(p => p.id === viewingOP.productId)?.micra}</div>
                        <div><span className="font-bold">COR DA SACOLA:</span> {products.find(p => p.id === viewingOP.productId)?.color}</div>
                      </div>
                      <div className="flex flex-wrap justify-between border-b border-slate-200 pb-2 gap-2">
                        <div><span className="font-bold">EXTRUSÃO:</span> {viewingOP.extrusion || '---'}</div>
                        <div><span className="font-bold">CORTE:</span> {viewingOP.cutting || '---'}</div>
                        <div><span className="font-bold">PESO ALVO:</span> {viewingOP.targetWeight} KG</div>
                      </div>
                    </div>

                    {/* Production Steps */}
                    {['Extrusão', 'Impressão', 'Corte e Solda', 'Empacotamento'].map(step => (
                      <div key={step} className="border-t-2 border-slate-900">
                        <div className="bg-slate-100 font-bold px-2 py-1 border-b border-slate-900 text-center uppercase">{step} - INFORMAR QUANTIDADE</div>
                        <div className="grid grid-cols-3 h-16">
                          <div className="border-r border-slate-900 p-1 flex flex-col justify-between">
                            <div>DATA INÍCIO: ___/___/___</div>
                            <div>DATA FIM: ___/___/___</div>
                          </div>
                          <div className="border-r border-slate-900 p-1 flex flex-col justify-between">
                            <div>OPERADOR: ________________</div>
                            <div>QUANTIDADE: _______________</div>
                          </div>
                          <div className="p-1">OBS:</div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 text-[8px] italic">* Este documento deve ser devolvido ao escritório com todos os campos preenchidos.</div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const Production = ({ ops, onAdvanceOP }: { 
  ops: ProductionOP[], 
  onAdvanceOP: (op: ProductionOP) => void
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [newOP, setNewOP] = useState({ client: '', productType: 'Sacola', quantity: 0 });
  
  const handleCreateOP = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDoc(collection(db, 'production'), {
      ...newOP,
      status: 'Extrusão',
      createdAt: new Date().toISOString(),
      history: [{ step: 'Abertura', date: new Date().toISOString() }]
    });
    setShowAdd(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Rastreamento de Produção</h2>
          <p className="text-slate-500 text-sm">Controle de OPs de ponta a ponta.</p>
        </div>
        <button 
          onClick={() => setShowAdd(true)}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors shadow-lg shadow-indigo-200"
        >
          <Plus size={20} /> Abrir Nova OP
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {(ops || []).map(op => (
          <div key={op.id} className={`p-6 rounded-2xl shadow-sm border flex items-center justify-between transition-all ${
            op.status === 'Finalizado' || op.status === 'Entregue' 
              ? 'bg-emerald-50/50 border-emerald-100' 
              : 'bg-white border-slate-100'
          }`}>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{op.id}</span>
                <h4 className="font-bold text-slate-800">{op.client}</h4>
              </div>
              <div className="flex gap-4 text-sm text-slate-500">
                <span>{op.productType}</span>
                <span>{op.quantity} un</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  op.status === 'Finalizado' || op.status === 'Entregue' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                }`}>
                  {op.status}
                </span>
              </div>
            </div>
            
            {op.status !== 'Entregue' && op.status !== 'Finalizado' && (
              <button 
                onClick={() => onAdvanceOP(op)}
                className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl font-bold text-sm transition-all shadow-lg shadow-blue-100 flex items-center gap-2"
              >
                <Camera size={16} /> Dar Baixa
              </button>
            )}
          </div>
        ))}
      </div>

      <AnimatePresence>
        {showAdd && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-white rounded-3xl p-8 w-[95%] max-w-md max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold">Abrir Nova OP</h3>
                <button onClick={() => setShowAdd(false)}><X /></button>
              </div>
              <form onSubmit={handleCreateOP} className="space-y-4">
                <input placeholder="Cliente" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newOP.client} onChange={e => setNewOP({...newOP, client: e.target.value})} required />
                <select className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newOP.productType} onChange={e => setNewOP({...newOP, productType: e.target.value})}>
                  <option>Sacola</option>
                  <option>Bobina</option>
                </select>
                <input type="number" placeholder="Quantidade" className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" value={newOP.quantity} onChange={e => setNewOP({...newOP, quantity: Number(e.target.value)})} required />
                <button type="submit" className="w-full bg-indigo-600 text-white p-4 rounded-xl font-bold">Iniciar Produção</button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const Finance = ({ finance }: { finance: FinanceItem[] }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [newItem, setNewItem] = useState({ 
    description: '', 
    value: 0, 
    dueDate: '', 
    status: 'Pendente', 
    type: 'Pagar', 
    category: 'Outros',
    orderNumber: '',
    invoiceNumber: ''
  });
  
  // Filter states
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'Todos' | 'Receber' | 'Pagar'>('Todos');
  const [filterStatus, setFilterStatus] = useState<'Todos' | 'Pago' | 'Pendente' | 'Atrasado'>('Todos');

  // Proof Modal state
  const [selectedItemForProof, setSelectedItemForProof] = useState<FinanceItem | null>(null);
  const [proofFile, setProofFile] = useState<string>('');
  const [viewingProof, setViewingProof] = useState<FinanceItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState(false);

  const categories = ['Água', 'Energia', 'Funcionário', 'Matéria Prima', 'Venda', 'Outros'];

  const getStatus = (item: FinanceItem) => {
    if (item.status === 'Pago') return 'Pago';
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(item.dueDate);
    return dueDate < today ? 'Atrasado' : 'Pendente';
  };

  const filteredFinance = finance
    .filter(item => {
      const status = getStatus(item);
      const matchesSearch = item.description.toLowerCase().includes(searchTerm.toLowerCase()) || 
                           (item.category || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (item.invoiceNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (item.orderNumber || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesType = filterType === 'Todos' || item.type === filterType;
      const matchesStatus = filterStatus === 'Todos' || status === filterStatus;
      return matchesSearch && matchesType && matchesStatus;
    })
    .sort((a, b) => {
      const statusA = getStatus(a);
      const statusB = getStatus(b);
      if (statusA === 'Atrasado' && statusB !== 'Atrasado') return -1;
      if (statusA !== 'Atrasado' && statusB === 'Atrasado') return 1;
      return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    });

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    const reader = new FileReader();
    
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);

        const mappedData = data.map((row: any) => {
          let dueDate = '';
          if (row['Data']) {
            const parts = String(row['Data']).split('/');
            if (parts.length === 3) {
              dueDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
          }

          let value = 0;
          if (row['Valor']) {
            const valStr = String(row['Valor']).replace(/\./g, '').replace(',', '.');
            value = parseFloat(valStr) || 0;
          }

          return {
            orderNumber: String(row['Cód. Inter'] || row['Nº'] || ''),
            invoiceNumber: String(row['Nº boleto'] || row['NF-e'] || ''),
            description: `${row['Entidade'] || ''} - ${row['Descrição'] || ''}`.trim(),
            value,
            dueDate,
            status: (row['Situação'] === 'Confirmado' || row['Situação'] === 'Concretizada') ? 'Pago' : 'Pendente',
            type: 'Receber',
            category: row['Plano de c'] || 'Venda'
          };
        });

        for (const item of mappedData) {
          await addDoc(collection(db, 'finance'), item);
        }

        alert(`${mappedData.length} boletos importados com sucesso!`);
      } catch (error) {
        console.error('Erro ao importar Excel:', error);
        alert('Erro ao processar o arquivo Excel. Verifique o formato.');
      } finally {
        setIsImporting(false);
        e.target.value = '';
      }
    };

    reader.readAsBinaryString(file);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDoc(collection(db, 'finance'), newItem);
    setShowAdd(false);
    setNewItem({ 
      description: '', value: 0, dueDate: '', status: 'Pendente', type: 'Pagar', category: 'Outros',
      orderNumber: '', invoiceNumber: ''
    });
  };

  const handleMarkAsPaid = async () => {
    if (!selectedItemForProof || !proofFile) return;

    await updateDoc(doc(db, 'finance', selectedItemForProof.id), { 
      status: 'Pago',
      proofName: proofFile
    });
    
    setSelectedItemForProof(null);
    setProofFile('');
  };

  const confirmDelete = async () => {
    if (deletePassword !== 'SouPlastic@2024') {
      setDeleteError(true);
      return;
    }
    if (itemToDelete) {
      await deleteDoc(doc(db, 'finance', itemToDelete));
      setItemToDelete(null);
      setDeletePassword('');
      setDeleteError(false);
    }
  };

  const quickAdd = (category: string) => {
    setNewItem({
      ...newItem,
      category,
      description: `Conta de ${category} - ${new Date().toLocaleDateString('pt-BR', { month: 'long' })}`,
      type: 'Pagar'
    });
    setShowAdd(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Financeiro</h2>
          <p className="text-slate-500 text-sm">Controle de entradas e saídas da SouPlastic.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={() => setShowAdd(true)}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors shadow-lg shadow-blue-200"
          >
            <Plus size={20} /> Novo Lançamento
          </button>
          <label className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 transition-colors shadow-lg shadow-emerald-200 cursor-pointer">
            {isImporting ? <Loader2 className="animate-spin" size={20} /> : <FileUp size={20} />}
            {isImporting ? 'Importando...' : 'Importar Excel'}
            <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleExcelImport} disabled={isImporting} />
          </label>
        </div>
      </div>

      {/* Atalhos de Contas Básicas */}
      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
        <p className="text-xs font-bold text-slate-400 uppercase mb-3 tracking-wider">Lançamentos Rápidos (Contas Básicas)</p>
        <div className="flex flex-wrap gap-2">
          {['Água', 'Energia', 'Funcionário', 'Matéria Prima'].map(cat => (
            <button 
              key={cat}
              onClick={() => quickAdd(cat)}
              className="px-4 py-2 bg-slate-50 hover:bg-blue-50 hover:text-blue-600 border border-slate-200 rounded-xl text-sm font-semibold transition-all flex items-center gap-2"
            >
              <Plus size={14} /> {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Filtros e Pesquisa */}
      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col md:flex-row gap-4">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input 
            type="text"
            placeholder="Pesquisar por descrição, categoria, NF-e ou Nº..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <select 
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium"
            value={filterType}
            onChange={e => setFilterType(e.target.value as any)}
          >
            <option value="Todos">Todos Tipos</option>
            <option value="Receber">Receber</option>
            <option value="Pagar">Pagar</option>
          </select>
          <select 
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium"
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value as any)}
          >
            <option value="Todos">Todos Status</option>
            <option value="Pendente">Pendente</option>
            <option value="Atrasado">Atrasado</option>
            <option value="Pago">Pago</option>
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100">
                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Nº</th>
                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Cliente</th>
                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider">Data</th>
                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">Situação</th>
                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-right">Valor</th>
                <th className="p-4 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredFinance.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center">
                    <div className="bg-slate-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Search size={32} className="text-slate-300" />
                    </div>
                    <p className="text-slate-500 font-medium">Nenhum boleto encontrado.</p>
                  </td>
                </tr>
              ) : (
                filteredFinance.map(item => {
                  const status = getStatus(item);
                  return (
                    <tr key={item.id} className={`hover:bg-slate-50/50 transition-colors ${status === 'Atrasado' ? 'bg-red-50/20' : ''}`}>
                      <td className="p-4 text-sm text-slate-500 font-mono">{item.orderNumber || '-'}</td>
                      <td className="p-4">
                        <p className="text-sm font-bold text-slate-800">{item.description}</p>
                        <p className="text-[10px] text-slate-400 italic">({item.category || 'Outros'})</p>
                      </td>
                      <td className="p-4 text-sm text-slate-600">{new Date(item.dueDate).toLocaleDateString('pt-BR')}</td>
                      <td className="p-4 text-center">
                        <button 
                          onClick={() => status === 'Pago' ? setViewingProof(item) : setSelectedItemForProof(item)}
                          className="hover:opacity-80 transition-opacity"
                        >
                          {status === 'Pago' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 bg-green-500 text-white text-[10px] font-bold rounded uppercase">Concretizada</span>
                          ) : status === 'Atrasado' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 bg-red-600 text-white text-[10px] font-bold rounded uppercase animate-pulse">Atrasado</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-1 bg-slate-200 text-slate-600 text-[10px] font-bold rounded uppercase">Pendente</span>
                          )}
                        </button>
                      </td>
                      <td className={`p-4 text-sm font-black text-right ${item.type === 'Receber' ? 'text-green-600' : 'text-red-600'}`}>
                        {item.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-4">
                        <div className="flex items-center justify-center gap-1">
                          <button 
                            onClick={() => item.status === 'Pago' ? setViewingProof(item) : setSelectedItemForProof(item)}
                            className="p-1.5 bg-[#f39c12] text-white rounded hover:opacity-80 transition-all"
                            title="Ver Detalhes / Comprovante"
                          >
                            <FileDown size={14} />
                          </button>
                          <button 
                            onClick={() => setItemToDelete(item.id)}
                            className="p-1.5 bg-[#dd4b39] text-white rounded hover:opacity-80 transition-all"
                            title="Excluir"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Comprovante */}
      <AnimatePresence>
        {selectedItemForProof && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-2xl p-8 w-[95%] max-w-md shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold">Anexar Comprovante</h3>
                <button onClick={() => { setSelectedItemForProof(null); setProofFile(''); }} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>
              
              <div className="bg-slate-50 p-4 rounded-xl mb-6 border border-slate-100">
                <p className="text-xs font-bold text-slate-400 uppercase mb-1">Item</p>
                <p className="font-bold text-slate-800">{selectedItemForProof.description}</p>
                <p className="text-sm font-bold text-blue-600 mt-1">R$ {selectedItemForProof.value.toLocaleString('pt-BR')}</p>
              </div>

              <div className="space-y-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-2 mb-4">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Nº Pedido:</span>
                    <span className="font-bold text-slate-800">{selectedItemForProof.orderNumber || '-'}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Descrição:</span>
                    <span className="font-bold text-slate-800">{selectedItemForProof.description}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Valor:</span>
                    <span className="font-bold text-slate-900">R$ {selectedItemForProof.value.toLocaleString('pt-BR')}</span>
                  </div>
                </div>

                <p className="text-sm text-slate-600">Para marcar este boleto como **Pago**, você precisa anexar o comprovante de pagamento.</p>
                
                <label className="block">
                  <div className={`
                    border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer
                    ${proofFile ? 'border-green-500 bg-green-50' : 'border-slate-200 hover:border-blue-500 hover:bg-blue-50'}
                  `}>
                    {proofFile ? (
                      <div className="flex flex-col items-center gap-2 text-green-600">
                        <CheckCircle2 size={32} />
                        <p className="font-bold text-sm">{proofFile}</p>
                        <button onClick={(e) => { e.preventDefault(); setProofFile(''); }} className="text-xs text-red-500 underline">Remover</button>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-slate-400">
                        <FileUp size={32} />
                        <p className="font-bold text-sm">Clique para selecionar o arquivo</p>
                        <p className="text-xs">PDF, JPG ou PNG</p>
                      </div>
                    )}
                    <input 
                      type="file" 
                      className="hidden" 
                      onChange={(e) => setProofFile(e.target.files?.[0]?.name || '')} 
                    />
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-3 mt-6">
                  <button 
                    onClick={() => { setSelectedItemForProof(null); setProofFile(''); }}
                    className="w-full p-4 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition-all"
                  >
                    Fechar
                  </button>
                  <button 
                    disabled={!proofFile}
                    onClick={handleMarkAsPaid}
                    className={`
                      w-full p-4 rounded-xl font-bold transition-all flex items-center justify-center gap-2
                      ${proofFile ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-slate-50 text-slate-300 cursor-not-allowed'}
                    `}
                  >
                    <CheckCircle2 size={20} /> Pagar
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Visualização de Comprovante */}
      <AnimatePresence>
        {viewingProof && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-2xl p-8 w-[95%] max-w-md shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold">Detalhes do Boleto</h3>
                <button onClick={() => setViewingProof(null)} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>
              
              <div className="bg-green-50 p-6 rounded-2xl border border-green-100 text-center mb-6">
                <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Paperclip size={32} />
                </div>
                <p className="font-bold text-slate-800 mb-1">{viewingProof.proofName}</p>
                <p className="text-xs text-slate-500 italic">Arquivo anexado em: {new Date().toLocaleDateString('pt-BR')}</p>
              </div>

              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Nº Pedido:</span>
                  <span className="font-bold text-slate-800">{viewingProof.orderNumber || '-'}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Categoria:</span>
                  <span className="font-bold text-slate-800">{viewingProof.category || 'Outros'}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Descrição:</span>
                  <span className="font-bold text-slate-800">{viewingProof.description}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Valor Pago:</span>
                  <span className="font-bold text-green-600">R$ {viewingProof.value.toLocaleString('pt-BR')}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Data Vencimento:</span>
                  <span className="font-bold text-slate-800">{new Date(viewingProof.dueDate).toLocaleDateString('pt-BR')}</span>
                </div>
              </div>

              <button 
                onClick={() => setViewingProof(null)}
                className="w-full mt-8 bg-slate-900 text-white p-4 rounded-xl font-bold hover:bg-slate-800 transition-colors"
              >
                Fechar
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Confirmação de Exclusão */}
      <AnimatePresence>
        {itemToDelete && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-2xl p-8 w-[95%] max-w-sm shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold text-red-600">Confirmar Exclusão</h3>
                <button onClick={() => { setItemToDelete(null); setDeletePassword(''); setDeleteError(false); }} className="p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-600 transition-colors">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <p className="text-sm text-slate-600">Esta ação é irreversível. Por favor, digite a senha de segurança para continuar.</p>
                
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase mb-1">Senha de Segurança</label>
                  <input 
                    type="password"
                    placeholder="Digite a senha..."
                    className={`w-full p-4 bg-slate-50 border rounded-xl outline-none focus:ring-2 transition-all ${deleteError ? 'border-red-500 focus:ring-red-200' : 'border-slate-200 focus:ring-blue-200'}`}
                    value={deletePassword}
                    onChange={(e) => { setDeletePassword(e.target.value); setDeleteError(false); }}
                    onKeyDown={(e) => e.key === 'Enter' && confirmDelete()}
                    autoFocus
                  />
                  {deleteError && <p className="text-xs text-red-500 mt-1 font-bold">Senha incorreta!</p>}
                </div>

                <div className="grid grid-cols-2 gap-3 mt-6">
                  <button 
                    onClick={() => { setItemToDelete(null); setDeletePassword(''); setDeleteError(false); }}
                    className="w-full p-4 rounded-xl font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={confirmDelete}
                    className="w-full p-4 rounded-xl font-bold bg-red-600 text-white hover:bg-red-700 transition-all shadow-lg shadow-red-100"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAdd && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-2xl p-8 w-[95%] max-w-md shadow-2xl max-h-[90vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold">Novo Lançamento</h3>
                <button onClick={() => setShowAdd(false)} className="text-slate-400 hover:text-slate-600"><X /></button>
              </div>
              <form onSubmit={handleAdd} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Tipo</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      type="button"
                      onClick={() => setNewItem({...newItem, type: 'Receber' as any})}
                      className={`p-2 rounded-xl font-bold border ${newItem.type === 'Receber' ? 'bg-green-50 border-green-200 text-green-600' : 'border-slate-200 text-slate-400'}`}
                    >
                      Receber
                    </button>
                    <button 
                      type="button"
                      onClick={() => setNewItem({...newItem, type: 'Pagar' as any})}
                      className={`p-2 rounded-xl font-bold border ${newItem.type === 'Pagar' ? 'bg-red-50 border-red-200 text-red-600' : 'border-slate-200 text-slate-400'}`}
                    >
                      Pagar
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Categoria</label>
                  <select 
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    value={newItem.category}
                    onChange={e => setNewItem({...newItem, category: e.target.value})}
                  >
                    {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Descrição</label>
                  <input 
                    required
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    value={newItem.description}
                    onChange={e => setNewItem({...newItem, description: e.target.value})}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Nº Pedido</label>
                    <input 
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                      value={newItem.orderNumber}
                      onChange={e => setNewItem({...newItem, orderNumber: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Valor (R$)</label>
                    <input 
                      type="number"
                      step="0.01"
                      required
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                      value={newItem.value}
                      onChange={e => setNewItem({...newItem, value: Number(e.target.value)})}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Vencimento</label>
                    <input 
                      type="date"
                      required
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                      value={newItem.dueDate}
                      onChange={e => setNewItem({...newItem, dueDate: e.target.value})}
                    />
                  </div>
                </div>
                <button type="submit" className="w-full bg-blue-600 text-white p-3 rounded-xl font-bold hover:bg-blue-700 transition-colors">
                  Salvar Lançamento
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

// --- Main App ---

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'stock' | 'orders' | 'finance' | 'production' | 'clients'>('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [production, setProduction] = useState<ProductionOP[]>([]);
  const [capturingPhotoFor, setCapturingPhotoFor] = useState<ProductionOP | null>(null);
  const [pendingQuantity, setPendingQuantity] = useState<number | null>(null);
  const [showQuantityModal, setShowQuantityModal] = useState<ProductionOP | null>(null);
  const [tempQuantity, setTempQuantity] = useState<string>('');
  const [user, setUser] = useState<any>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Global States
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [finance, setFinance] = useState<FinanceItem[]>([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Real-time Sync
  useEffect(() => {
    if (!user) return;

    const unsubClients = onSnapshot(collection(db, 'clients'), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Client));
      setClients(data);
      (window as any).appState = { ...(window as any).appState, clients: data };
    });

    const unsubProducts = onSnapshot(collection(db, 'products'), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
      setProducts(data);
      (window as any).appState = { ...(window as any).appState, products: data };
    });

    const unsubOrders = onSnapshot(query(collection(db, 'orders'), orderBy('date', 'desc')), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      setOrders(data);
      (window as any).appState = { ...(window as any).appState, orders: data };
    });

    const unsubStock = onSnapshot(collection(db, 'stock'), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      setStock(data);
      (window as any).appState = { ...(window as any).appState, stock: data };
    });

    const unsubProduction = onSnapshot(query(collection(db, 'production'), orderBy('createdAt', 'desc')), (snap) => {
      setProduction(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ProductionOP)));
    });

    const unsubFinance = onSnapshot(query(collection(db, 'finance'), orderBy('dueDate', 'desc')), (snap) => {
      setFinance(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any)));
    });

    return () => {
      unsubClients();
      unsubProducts();
      unsubOrders();
      unsubStock();
      unsubProduction();
      unsubFinance();
    };
  }, [user]);

  if (!isAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="animate-spin text-blue-600" size={48} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white p-8 md:p-12 rounded-[40px] shadow-2xl max-w-md w-full text-center"
        >
          <div className="w-20 h-20 bg-blue-600 rounded-3xl flex items-center justify-center text-white font-black text-4xl mx-auto mb-8 shadow-xl shadow-blue-100">S</div>
          <h1 className="text-3xl font-black text-slate-900 mb-2">SouPlastic ERP</h1>
          <p className="text-slate-500 mb-10">Sistema de Gestão Industrial</p>
          
          <button 
            onClick={loginWithGoogle}
            className="w-full flex items-center justify-center gap-3 bg-white border-2 border-slate-100 p-4 rounded-2xl font-bold text-slate-700 hover:bg-slate-50 hover:border-blue-100 transition-all shadow-sm"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-6 h-6" />
            Entrar com Google
          </button>
        </motion.div>
      </div>
    );
  }

  const handleAdvanceOP = (op: ProductionOP) => {
    setTempQuantity(op.quantity.toString());
    setShowQuantityModal(op);
  };

  const confirmQuantity = () => {
    if (!showQuantityModal) return;
    const qty = Number(tempQuantity) || showQuantityModal.quantity;
    setPendingQuantity(qty);
    setCapturingPhotoFor(showQuantityModal);
    setShowQuantityModal(null);
    
    // Trigger click after a short delay to ensure modal is closing and focus is back
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 100);
  };

  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !capturingPhotoFor || pendingQuantity === null) {
      setCapturingPhotoFor(null);
      setPendingQuantity(null);
      return;
    }

    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64Photo = reader.result as string;
      
      const opRef = doc(db, 'production', capturingPhotoFor.id);
      const opSnap = await getDoc(opRef);
      
      if (opSnap.exists()) {
        const opData = opSnap.data() as ProductionOP;
        const newStatus = 'Finalizado';
        const now = new Date().toISOString();
        
        await updateDoc(opRef, {
          status: newStatus,
          finishedAt: now,
          photoUrl: base64Photo,
          finishedQuantity: pendingQuantity,
          history: [
            ...(opData.history || []),
            {
              step: newStatus,
              date: now,
              data: { photo: base64Photo, finishedQuantity: pendingQuantity }
            }
          ]
        });
      }

      setCapturingPhotoFor(null);
      setPendingQuantity(null);
    };
    reader.readAsDataURL(file);
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'clients', label: 'Clientes', icon: Users },
    { id: 'stock', label: 'Estoque', icon: Package },
    { id: 'orders', label: 'Pedidos', icon: ShoppingCart },
    { id: 'production', label: 'Rastreamento', icon: Clock },
    { id: 'finance', label: 'Financeiro', icon: DollarSign },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans text-slate-900">
      {/* Sidebar Mobile Overlay */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className={`
        fixed inset-y-0 left-0 w-64 bg-white border-r border-slate-200 z-50 transition-transform duration-300 lg:translate-x-0 lg:static
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
        <div className="p-6">
          <div className="flex items-center gap-3 mb-10">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white font-black text-xl">S</div>
            <span className="text-xl font-black tracking-tight text-slate-800">SouPlastic</span>
          </div>

          <nav className="space-y-2">
            {navItems.map(item => (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id as any);
                  setIsSidebarOpen(false);
                }}
                className={`
                  w-full flex items-center gap-3 px-4 py-3 rounded-xl font-semibold transition-all
                  ${activeTab === item.id 
                    ? 'bg-blue-50 text-blue-600 shadow-sm' 
                    : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'}
                `}
              >
                <item.icon size={20} />
                {item.label}
                {activeTab === item.id && (
                  <motion.div layoutId="active-pill" className="ml-auto">
                    <ChevronRight size={16} />
                  </motion.div>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="absolute bottom-0 left-0 w-full p-6">
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-400 uppercase mb-1">Usuário</p>
              <p className="text-sm font-bold text-slate-700 truncate">{user.displayName || 'Admin'}</p>
            </div>
            <button 
              onClick={logout}
              className="p-2 text-slate-400 hover:text-red-500 transition-colors"
              title="Sair"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 lg:hidden">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-black">S</div>
            <span className="font-black tracking-tight">SouPlastic</span>
          </div>
          <button onClick={() => setIsSidebarOpen(true)} className="p-2 text-slate-600">
            <Menu size={24} />
          </button>
        </header>

        <div className="p-6 lg:p-10 max-w-7xl mx-auto w-full">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
            >
              {activeTab === 'dashboard' && <Dashboard orders={orders} stock={stock} finance={finance} production={production} />}
              {activeTab === 'clients' && <Clients />}
              {activeTab === 'stock' && <Stock />}
              {activeTab === 'orders' && (
                <Orders 
                  production={production} 
                  onAdvanceOP={handleAdvanceOP} 
                />
              )}
              {activeTab === 'production' && (
                <Production 
                  ops={production} 
                  onAdvanceOP={handleAdvanceOP} 
                />
              )}
              {activeTab === 'finance' && <Finance finance={finance} />}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Modal para Quantidade */}
        <AnimatePresence>
          {showQuantityModal && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-3xl p-8 w-full max-w-sm shadow-2xl"
              >
                <h3 className="text-xl font-bold text-slate-900 mb-2">Quantidade Produzida</h3>
                <p className="text-sm text-slate-500 mb-6">Pedido original: {showQuantityModal.quantity} un</p>
                
                <input 
                  type="number"
                  className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-2xl font-black text-center outline-none focus:ring-2 focus:ring-blue-500 mb-6"
                  value={tempQuantity}
                  onChange={e => setTempQuantity(e.target.value)}
                  autoFocus
                />
                
                <div className="grid grid-cols-2 gap-3">
                  <button 
                    onClick={() => setShowQuantityModal(null)}
                    className="p-4 rounded-2xl font-bold text-slate-400 hover:bg-slate-50 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={confirmQuantity}
                    className="p-4 rounded-2xl font-bold bg-blue-600 text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-100"
                  >
                    Confirmar
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Hidden File Input for Photo Capture */}
        <input 
          type="file" 
          accept="image/*" 
          capture="environment" 
          className="hidden" 
          ref={fileInputRef} 
          onChange={handlePhotoCapture} 
        />
      </main>
    </div>
  );
}
