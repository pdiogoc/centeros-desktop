# CenterOS para Windows

Programa que abre o sistema CenterOS (https://center-celulares.vercel.app) numa janela própria
e manda cada impressão direto para a impressora certa, sem abrir a janela do Chrome:

- **OS e folhas A4** → impressora A4 (ex.: Epson)
- **Cupom** (cupom da OS, orçamento, recibo, caixa) → impressora térmica
- **Etiquetas** → impressora de etiqueta

As impressoras são escolhidas uma vez em cada computador, no menu **Impressoras**.
O sistema em si atualiza sozinho (o programa só abre o site); o programa se atualiza sozinho
pelas versões publicadas aqui em *Releases*.

## Instalar
Baixe `CenterOS-Setup-x.y.z.exe` em **Releases** e abra. Na primeira vez o Windows pode avisar
"programa desconhecido": clique em **Mais informações → Executar assim mesmo**.

## Desinstalar
Configurações do Windows → Aplicativos → CenterOS → Desinstalar.

## Nova versão
Aumente `version` no `package.json` e crie a tag `vX.Y.Z`; o GitHub Actions gera e publica o instalador.

Este repositório não guarda nenhum dado da loja.

## Como imprime
O programa monta um PDF do tamanho exato da página (cupom de 80 mm, A4 ou etiqueta) e envia pelo
[SumatraPDF](https://www.sumatrapdfreader.org) (GPLv3, incluído no instalador sem modificações) para a impressora escolhida.
Se isso falhar, tenta a impressão direta do navegador.
