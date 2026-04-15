import express from "express";
import { createServer as createViteServer } from "vite";
import fs from "fs/promises";
import path from "path";
import multer from "multer";
import { createRequire } from "module";
import PdfParser from "pdf2json";

const require = createRequire(import.meta.url);

const upload = multer({ storage: multer.memoryStorage() });

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  const DATA_DIR = path.join(process.cwd(), "data");

  // Ensure data directory exists
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (err) {
    console.error("Error creating data directory:", err);
  }

  async function readData(filename: string) {
    try {
      const filePath = path.join(DATA_DIR, filename);
      const data = await fs.readFile(filePath, "utf-8");
      return JSON.parse(data);
    } catch (error) {
      return [];
    }
  }

  async function writeData(filename: string, data: any) {
    const filePath = path.join(DATA_DIR, filename);
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
  }

  // Dashboard Metrics
  app.get("/api/dashboard", async (req, res) => {
    const orders = await readData("orders.json");
    const stock = await readData("stock.json");
    const finance = await readData("finance.json");

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const monthlySales = orders
      .filter((o: any) => {
        const d = new Date(o.date);
        return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      })
      .reduce((acc: number, o: any) => acc + (o.totalValue || 0), 0);

    const criticalStock = stock.filter((s: any) => s.quantity < (s.minQuantity || 100));

    const overdueBills = finance.filter((f: any) => {
      const dueDate = new Date(f.dueDate);
      return f.status === "Pendente" && dueDate < now;
    });

    const production = await readData("production.json");
    const openOrdersCount = orders.filter((o: any) => {
      const orderOPs = production.filter((p: any) => p.orderId === o.id);
      return orderOPs.length > 0 && orderOPs.some((p: any) => p.status !== "Entregue");
    }).length;

    res.json({
      monthlySales,
      openOrdersCount,
      criticalStockCount: criticalStock.length,
      criticalStock,
      overdueBills,
    });
  });

  // Stock Management
  app.get("/api/stock", async (req, res) => {
    res.json(await readData("stock.json"));
  });

  app.post("/api/stock", async (req, res) => {
    const stock = await readData("stock.json");
    const newItem = { id: Date.now(), ...req.body };
    stock.push(newItem);
    await writeData("stock.json", stock);
    res.status(201).json(newItem);
  });

  app.patch("/api/stock/:id", async (req, res) => {
    const stock = await readData("stock.json");
    const index = stock.findIndex((s: any) => s.id === Number(req.params.id));
    if (index !== -1) {
      stock[index] = { ...stock[index], ...req.body };
      await writeData("stock.json", stock);
      res.json(stock[index]);
    } else {
      res.status(404).send("Not found");
    }
  });

  app.delete("/api/stock/:id", async (req, res) => {
    const stock = await readData("stock.json");
    const updatedStock = stock.filter((s: any) => s.id !== Number(req.params.id));
    await writeData("stock.json", updatedStock);
    res.status(204).send();
  });

  // Clients Management
  app.get("/api/clients", async (req, res) => {
    res.json(await readData("clients.json"));
  });

  app.post("/api/clients", async (req, res) => {
    const clients = await readData("clients.json");
    const newClient = { id: `CLI-${Date.now()}`, ...req.body };
    clients.push(newClient);
    await writeData("clients.json", clients);
    res.status(201).json(newClient);
  });

  // Products Management
  app.get("/api/products", async (req, res) => {
    res.json(await readData("products.json"));
  });

  app.post("/api/products", async (req, res) => {
    const products = await readData("products.json");
    const id = `PRD-${Date.now()}`;
    const newProduct = { ...req.body, id };
    products.push(newProduct);
    await writeData("products.json", products);
    res.status(201).json(newProduct);
  });

  // Labels Management
  app.get("/api/labels", async (req, res) => {
    res.json(await readData("labels.json"));
  });

  app.post("/api/stock/entry", async (req, res) => {
    const stock = await readData("stock.json");
    const labels = await readData("labels.json");
    
    const { materialId, totalQuantity, bagWeight, supplier, batchNumber } = req.body;
    
    const materialIndex = stock.findIndex((s: any) => s.id === Number(materialId));
    if (materialIndex === -1) return res.status(404).send("Material not found");
    
    const numBags = Math.floor(totalQuantity / bagWeight);
    const newLabels = [];
    const timestamp = Date.now();
    
    for (let i = 1; i <= numBags; i++) {
      newLabels.push({
        id: `LBL-${timestamp}-${i}`,
        materialId,
        materialName: stock[materialIndex].name,
        weight: bagWeight,
        unit: stock[materialIndex].unit,
        supplier,
        batchNumber,
        status: 'Disponível',
        createdAt: new Date().toISOString()
      });
    }
    
    // Update stock quantity
    stock[materialIndex].quantity += totalQuantity;
    
    const updatedLabels = [...labels, ...newLabels];
    await writeData("stock.json", stock);
    await writeData("labels.json", updatedLabels);
    
    res.status(201).json({ message: "Entrada realizada com sucesso", labels: newLabels });
  });

  app.post("/api/labels/consume", async (req, res) => {
    const labels = await readData("labels.json");
    const stock = await readData("stock.json");
    
    const { labelId } = req.body;
    const labelIndex = labels.findIndex((l: any) => l.id === labelId);
    
    if (labelIndex === -1) return res.status(404).send("Etiqueta não encontrada");
    if (labels[labelIndex].status === 'Consumido') return res.status(400).send("Etiqueta já consumida");
    
    const label = labels[labelIndex];
    const materialIndex = stock.findIndex((s: any) => s.id === Number(label.materialId));
    
    if (materialIndex !== -1) {
      stock[materialIndex].quantity -= label.weight;
      labels[labelIndex].status = 'Consumido';
      labels[labelIndex].consumedAt = new Date().toISOString();
      
      await writeData("stock.json", stock);
      await writeData("labels.json", labels);
      
      res.json({ message: "Baixa realizada com sucesso", material: stock[materialIndex] });
    } else {
      res.status(404).send("Material não encontrado para esta etiqueta");
    }
  });

  // Orders Management
  app.get("/api/orders", async (req, res) => {
    res.json(await readData("orders.json"));
  });

  app.post("/api/orders", async (req, res) => {
    const orders = await readData("orders.json");
    const production = await readData("production.json");
    const products = await readData("products.json");
    
    const { clientId, clientName, items } = req.body;
    
    const totalValue = items.reduce((acc: number, item: any) => acc + (item.quantity * item.unitPrice), 0);
    const totalWeight = items.reduce((acc: number, item: any) => acc + item.calculatedWeight, 0);

    const newOrder = {
      id: Date.now(),
      clientId,
      clientName,
      items,
      totalValue,
      totalWeight,
      status: "Pendente",
      date: new Date().toISOString()
    };

    orders.push(newOrder);
    await writeData("orders.json", orders);

    // Automatically generate OPs for each item in the order
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const product = products.find((p: any) => p.id === item.productId);
      const opNumber = production.length + 1 + i;
      const newOP = {
        id: `OP-${String(opNumber).padStart(5, '0')}`,
        orderId: newOrder.id,
        client: clientName,
        productId: item.productId,
        productName: item.productName,
        productType: product?.type || 'Sacola',
        quantity: item.quantity,
        targetWeight: item.calculatedWeight,
        extrusion: product?.extrusion || '',
        cutting: product?.cutting || '',
        materialMix: product?.materialMix || [],
        status: 'Extrusão',
        history: [{ step: 'Criação', data: { timestamp: new Date().toISOString() } }],
        createdAt: new Date().toISOString()
      };
      production.push(newOP);
    }
    await writeData("production.json", production);

    res.status(201).json(newOrder);
  });

  app.delete("/api/orders/:id", async (req, res) => {
    const orders = await readData("orders.json");
    const production = await readData("production.json");
    
    const orderId = Number(req.params.id);
    const updatedOrders = orders.filter((o: any) => o.id !== orderId);
    const updatedProduction = production.filter((p: any) => p.orderId !== orderId);
    
    await writeData("orders.json", updatedOrders);
    await writeData("production.json", updatedProduction);
    
    res.status(204).send();
  });

  // Finance Management
  app.get("/api/finance", async (req, res) => {
    res.json(await readData("finance.json"));
  });

  app.post("/api/finance", async (req, res) => {
    const finance = await readData("finance.json");
    const newItem = { id: Date.now(), ...req.body };
    finance.push(newItem);
    await writeData("finance.json", finance);
    res.status(201).json(newItem);
  });

  app.post("/api/finance/bulk", async (req, res) => {
    const finance = await readData("finance.json");
    const newItems = req.body.map((item: any, index: number) => ({
      id: Date.now() + index,
      ...item
    }));
    const updatedFinance = [...finance, ...newItems];
    await writeData("finance.json", updatedFinance);
    res.status(201).json(newItems);
  });

  app.patch("/api/finance/:id", async (req, res) => {
    const finance = await readData("finance.json");
    const index = finance.findIndex((f: any) => f.id === Number(req.params.id));
    if (index !== -1) {
      finance[index] = { ...finance[index], ...req.body };
      await writeData("finance.json", finance);
      res.json(finance[index]);
    } else {
      res.status(404).send("Not found");
    }
  });

  app.delete("/api/finance/:id", async (req, res) => {
    const finance = await readData("finance.json");
    const updatedFinance = finance.filter((f: any) => f.id !== Number(req.params.id));
    await writeData("finance.json", updatedFinance);
    res.status(204).send();
  });

  // Production Flow Management
  app.get("/api/production", async (req, res) => {
    res.json(await readData("production.json"));
  });

  app.post("/api/production", async (req, res) => {
    const production = await readData("production.json");
    const newOP = { 
      id: `OP-${Date.now()}`, 
      status: 'Extrusão', 
      history: [],
      createdAt: new Date().toISOString(),
      ...req.body 
    };
    production.push(newOP);
    await writeData("production.json", production);
    res.status(201).json(newOP);
  });

  app.post("/api/production/:id/step", async (req, res) => {
    const production = await readData("production.json");
    const stock = await readData("stock.json");
    const opIndex = production.findIndex((p: any) => p.id === req.params.id);
    
    if (opIndex === -1) return res.status(404).send("OP not found");
    
    const { step, data } = req.body;
    const op = production[opIndex];
    
    // Logic for deducting stock based on step
    if (step === 'Extrusão') {
      // Deduct PEBD/PEAD and Pigment
      if (data.mainMaterialId) {
        const { mainMaterialId, pigmentId, totalWeight, pigmentPercent } = data;
        const mainQty = totalWeight * (1 - (pigmentPercent || 0) / 100);
        const pigmentQty = totalWeight * ((pigmentPercent || 0) / 100);
        
        const mainIdx = stock.findIndex((s: any) => s.id === Number(mainMaterialId));
        const pigIdx = stock.findIndex((s: any) => s.id === Number(pigmentId));
        
        if (mainIdx !== -1) stock[mainIdx].quantity -= mainQty;
        if (pigIdx !== -1) stock[pigIdx].quantity -= pigmentQty;
      }
      op.status = 'Impressão';
    } else if (step === 'Impressão') {
      // Deduct Inks/Solvents
      if (data.inkId) {
        const { inkId, solventId, inkQty, solventQty } = data;
        const inkIdx = stock.findIndex((s: any) => s.id === Number(inkId));
        const solIdx = stock.findIndex((s: any) => s.id === Number(solventId));
        
        if (inkIdx !== -1) stock[inkIdx].quantity -= inkQty;
        if (solIdx !== -1) stock[solIdx].quantity -= solventQty;
      }
      op.status = 'Corte/Solda';
    } else if (step === 'Corte/Solda') {
      op.status = 'Expedição';
    } else if (step === 'Expedição' || step === 'Finalizar') {
      op.status = 'Finalizado';
      const oldQty = op.quantity;
      op.finishedQuantity = data.finishedQuantity || op.quantity;
      op.finishedAt = new Date().toISOString();
      
      // Update the associated order's total value proportionally
      const orders = await readData("orders.json");
      const orderIdx = orders.findIndex((o: any) => o.id === op.orderId);
      if (orderIdx !== -1) {
        const order = orders[orderIdx];
        // Find the specific item in the order. 
        // We assume items in order correspond to OPs. 
        // Since OPs are created from order items, we can try to match by productId.
        const itemIdx = order.items.findIndex((item: any) => item.productId === op.productId);
        if (itemIdx !== -1) {
          const item = order.items[itemIdx];
          const unitPrice = item.unitPrice || (item.quantity > 0 ? item.subtotal / item.quantity : 0);
          
          // Update item quantity and subtotal in the order
          item.originalQuantity = item.quantity; // Keep track of original
          item.quantity = op.finishedQuantity;
          item.subtotal = Number((item.quantity * unitPrice).toFixed(2));
          
          // Recalculate order total
          order.totalValue = Number(order.items.reduce((acc: number, it: any) => acc + (it.subtotal || (it.quantity * (it.unitPrice || 0))), 0).toFixed(2));
          
          console.log(`Order ${order.id} updated: New total ${order.totalValue} due to OP ${op.id} finished quantity ${op.finishedQuantity}`);
          await writeData("orders.json", orders);
        }
      }
    }
    
    op.history.push({ 
      step, 
      data: { ...data, photo: data.photo ? "Photo Captured" : null }, 
      timestamp: new Date().toISOString() 
    });

    if (data.photo) {
      op.photoUrl = data.photo; // Store base64 for now
    }
    
    await writeData("production.json", production);
    await writeData("stock.json", stock);
    res.json(op);
  });

  app.post("/api/orders/:id/deliver", async (req, res) => {
    const production = await readData("production.json");
    const orders = await readData("orders.json");
    const orderId = Number(req.params.id);
    
    const readyOPs = production.filter((p: any) => p.orderId === orderId && p.status === 'Finalizado');
    
    if (readyOPs.length === 0) {
      return res.status(400).send("Nenhum item pronto para entrega.");
    }
    
    readyOPs.forEach((p: any) => {
      p.status = 'Entregue';
    });
    
    // Update Order status if all OPs are delivered
    const orderIdx = orders.findIndex((o: any) => o.id === orderId);
    if (orderIdx !== -1) {
      const orderOPs = production.filter((p: any) => p.orderId === orderId);
      const allDelivered = orderOPs.every((p: any) => p.status === 'Entregue');
      if (allDelivered) {
        orders[orderIdx].status = 'Entregue';
      }
      await writeData("orders.json", orders);
    }
    
    await writeData("production.json", production);
    res.json({ deliveredCount: readyOPs.length, items: readyOPs });
  });

  // PDF Import Endpoint
  app.post("/api/import-pdf", upload.single("file"), async (req, res) => {
    console.log("PDF Import request received (No-AI mode)");
    try {
      if (!req.file) {
        console.error("No file in request");
        return res.status(400).send("No file uploaded");
      }

      console.log("File received:", req.file.originalname, "Size:", req.file.size);
      const dataBuffer = req.file.buffer;
      
      const pdfParser = new (PdfParser as any)(null, 1);
      
      const extractedText = await new Promise<string>((resolve, reject) => {
        pdfParser.on("pdfParser_dataError", (errData: any) => reject(errData.parserError));
        pdfParser.on("pdfParser_dataReady", () => {
          resolve(pdfParser.getRawTextContent());
        });
        pdfParser.parseBuffer(dataBuffer);
      });

      if (!extractedText || extractedText.trim().length === 0) {
        console.error("PDF extraction returned no text");
        return res.status(400).send("Não foi possível extrair texto deste PDF. Verifique se é um PDF de texto e não uma imagem escaneada.");
      }

      console.log("Extracted text length:", extractedText.length);

      // NO-AI PARSING LOGIC
      const lines = extractedText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      
      const OWNER_CNPJ = "61.124.519/0001-76";
      const OWNER_EMAIL = "souza@souplastic.com.br";
      const OWNER_NAME_KEYWORDS = ["SANIO", "SOUPLASTIC", "INDUSTRIA"];

      const result: any = {
        cliente: {
          razaoSocial: "",
          nomeFantasia: "",
          cnpj: "",
          endereco: "",
          cep: "",
          cidade: "",
          telefone: "",
          email: ""
        },
        itens: [],
        totalPedido: 0,
        dataPedido: new Date().toISOString(),
        numeroPedido: ""
      };

      // Try to find CNPJ (skip owner's)
      const cnpjRegex = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g;
      const cnpjMatches = extractedText.match(cnpjRegex);
      if (cnpjMatches) {
        const clientCnpj = cnpjMatches.find(c => c !== OWNER_CNPJ);
        result.cliente.cnpj = clientCnpj || cnpjMatches[0];
      }

      // Try to find CEP
      const cepRegex = /\d{5}-\d{3}/;
      const cepMatch = extractedText.match(cepRegex);
      if (cepMatch) result.cliente.cep = cepMatch[0];

      // Try to find Email (skip owner's)
      const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
      const emailMatches = extractedText.match(emailRegex);
      if (emailMatches) {
        const clientEmail = emailMatches.find(e => e.toLowerCase() !== OWNER_EMAIL.toLowerCase());
        result.cliente.email = clientEmail || emailMatches[0];
      }

      // Try to find Address
      const enderecoLine = lines.find(l => 
        (l.toLowerCase().includes("endereço:") || l.toLowerCase().includes("rua") || l.toLowerCase().includes("av.")) && 
        !OWNER_NAME_KEYWORDS.some(k => l.toUpperCase().includes(k)) &&
        l.length > 15
      );
      if (enderecoLine) {
        result.cliente.endereco = enderecoLine.replace(/endereço:/gi, "").trim();
      }

      // Try to find City
      const cidadeLine = lines.find(l => 
        l.includes("-") && l.split("-").length === 2 && 
        l.match(/[A-Z]{2}$/) && // Ends with UF
        !OWNER_NAME_KEYWORDS.some(k => l.toUpperCase().includes(k))
      );
      if (cidadeLine) {
        result.cliente.cidade = cidadeLine.trim();
      }

      // Try to find Date
      const dateRegex = /\d{2}\/\d{2}\/\d{4}/;
      const dateMatch = extractedText.match(dateRegex);
      if (dateMatch) {
        const parts = dateMatch[0].split('/');
        result.dataPedido = new Date(`${parts[2]}-${parts[1]}-${parts[0]}`).toISOString();
      }

      // Try to find Order Number
      const orderNumRegex = /(Pedido|Nº|Numero|Nro)[:\s]+(\d+)/i;
      const orderNumMatch = extractedText.match(orderNumRegex);
      if (orderNumMatch) result.numeroPedido = orderNumMatch[2];

      // Improved heuristic for items: look for lines with numbers that look like quantities and prices
      const extractedItens: any[] = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        const parts = line.split(/\s+/).filter(p => p.length > 0);
        
        // Helper to check if a string is a valid number (allowing . as thousand and , as decimal)
        const isNumeric = (s: string) => /^-?[\d.]+[,]?\d*$/.test(s) || /^-?[\d,]+[.]?\d*$/.test(s);

        // Find the last 3 numeric parts (Qty, Price, Total)
        let numericIndices: number[] = [];
        for (let j = parts.length - 1; j >= 0; j--) {
          if (isNumeric(parts[j])) {
            numericIndices.unshift(j);
          } else {
            // If we find a non-numeric part, stop looking for the sequence of 3 numbers
            // unless it's "UN" or similar unit
            if (parts[j].match(/^(UN|KG|L|MIL|BOB|UNID|QTD|PC|PÇ|CX)$/i)) {
              continue;
            }
            break;
          }
          if (numericIndices.length === 3) break;
        }

        if (numericIndices.length === 3) {
          const qtyIdx = numericIndices[0];
          const priceIdx = numericIndices[1];
          const totalIdx = numericIndices[2];

          const qtyStr = parts[qtyIdx].replace(/\./g, '').replace(',', '.');
          const priceStr = parts[priceIdx].replace(/\./g, '').replace(',', '.');
          const totalStr = parts[totalIdx].replace(/\./g, '').replace(',', '.');
          
          const qty = parseFloat(qtyStr);
          const price = parseFloat(priceStr);
          const total = parseFloat(totalStr);

          if (!isNaN(qty) && !isNaN(price) && qty > 0 && !line.toUpperCase().includes("TOTAL")) {
            // The name is everything before the first numeric part
            let name = parts.slice(0, qtyIdx).join(" ");
            let code = "";

            // Check if the previous line is part of this item
            if (i > 0) {
              const prevLine = lines[i-1].trim();
              // If prevLine starts with a long number (likely a code)
              const codeMatch = prevLine.match(/^(\d{8,14})\s+(.*)/);
              if (codeMatch) {
                code = codeMatch[1];
                name = (codeMatch[2] + " " + name).trim();
              } else if (prevLine.length > 0 && 
                         !prevLine.toUpperCase().includes("PRODUTOS") && 
                         !prevLine.toUpperCase().includes("CÓDIGO") &&
                         !prevLine.toUpperCase().includes("DADOS") &&
                         !prevLine.toUpperCase().includes("CLIENTE") &&
                         !prevLine.toUpperCase().includes("TOTAL")) {
                // Prepend prevLine if it doesn't look like a header
                name = (prevLine + " " + name).trim();
              }
            }

            // If still no code, check if the current name starts with a code
            if (!code) {
              const nameCodeMatch = name.match(/^(\d{5,14})\s+(.*)/);
              if (nameCodeMatch) {
                code = nameCodeMatch[1];
                name = nameCodeMatch[2];
              }
            }

            extractedItens.push({
              codigo: code,
              nome: name,
              quantidade: qty,
              precoUnitario: price,
              subtotal: total || Number((qty * price).toFixed(2))
            });
          }
        }
      }
      result.itens = extractedItens;

      // Calculate total
      if (result.itens.length > 0) {
        result.totalPedido = Number(result.itens.reduce((acc: number, item: any) => acc + (item.subtotal || 0), 0).toFixed(2));
      }

      // Try to find Razao Social
      // Heuristic: Look for lines that look like a company name, avoiding the owner's name
      // and looking for keywords like "CLIENTE", "DESTINATÁRIO", or lines near the client's CNPJ
      let foundRazao = "";
      
      // Look for a line that contains "Cliente:", "Destinatário:" or "Razão social:"
      const clienteLine = lines.find(l => 
        l.toLowerCase().includes("cliente:") || 
        l.toLowerCase().includes("destinatário:") || 
        l.toLowerCase().includes("razão social:")
      );
      if (clienteLine) {
        let namePart = clienteLine.replace(/cliente:|destinatário:|razão social:/gi, "").trim();
        // If it contains "Nome fantasia:", we should only take the part before it
        if (namePart.toLowerCase().includes("nome fantasia:")) {
          namePart = namePart.split(/nome fantasia:/i)[0].trim();
        }
        foundRazao = namePart;
      }

      if (!foundRazao) {
        // If not found, try to find the line immediately before or after the client CNPJ
        const clientCnpj = result.cliente.cnpj;
        const cnpjIdx = lines.findIndex(l => l.includes(clientCnpj) && clientCnpj !== "");
        if (cnpjIdx !== -1) {
          // Usually the name is just above the CNPJ
          if (cnpjIdx > 0) {
            const potentialName = lines[cnpjIdx-1];
            const isOwner = OWNER_NAME_KEYWORDS.some(k => potentialName.toUpperCase().includes(k));
            if (!isOwner) {
              foundRazao = potentialName;
            }
          }
          
          if (!foundRazao && cnpjIdx < lines.length - 1) {
            const potentialName = lines[cnpjIdx+1];
            const isOwner = OWNER_NAME_KEYWORDS.some(k => potentialName.toUpperCase().includes(k));
            if (!isOwner) {
              foundRazao = potentialName;
            }
          }
        }
      }

      if (!foundRazao && lines.length > 0) {
        // Fallback: search for the first line that doesn't contain owner keywords
        const nonOwnerLine = lines.find(l => {
          const isOwner = OWNER_NAME_KEYWORDS.some(k => l.toUpperCase().includes(k));
          return !isOwner && l.length > 5 && !l.includes("CNPJ") && !l.includes("@");
        });
        
        if (nonOwnerLine) {
          foundRazao = nonOwnerLine;
        } else {
          foundRazao = lines[0];
        }
      }

      // Clean up the name: remove "Nome fantasia" if it was captured in the string
      foundRazao = foundRazao.replace(/Nome fantasia/gi, "").trim();

      result.cliente.razaoSocial = foundRazao;

      console.log("Parsed data without AI:", JSON.stringify(result, null, 2));
      res.json(result);

    } catch (error) {
      console.error("Error parsing PDF without AI:", error);
      res.status(500).send("Erro ao processar o PDF sem IA: " + (error instanceof Error ? error.message : String(error)));
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
