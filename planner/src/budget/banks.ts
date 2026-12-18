// Banques et portefeuilles courants en France, avec leur logo (chargé depuis le site de la banque)
// et une couleur de secours (rond avec l'initiale si le logo ne charge pas).
export interface Bank { id: string; name: string; domain: string; color: string }

export const BANKS: Bank[] = [
  { id: 'bnp', name: 'BNP Paribas', domain: 'mabanque.bnpparibas', color: '#00915A' },
  { id: 'sg', name: 'Société Générale', domain: 'particuliers.sg.fr', color: '#E60028' },
  { id: 'ca', name: 'Crédit Agricole', domain: 'credit-agricole.fr', color: '#00A19A' },
  { id: 'bp', name: 'Banque Populaire', domain: 'banquepopulaire.fr', color: '#0069B4' },
  { id: 'ce', name: "Caisse d'Épargne", domain: 'caisse-epargne.fr', color: '#E2001A' },
  { id: 'lcl', name: 'LCL', domain: 'lcl.fr', color: '#1A3A8F' },
  { id: 'cm', name: 'Crédit Mutuel', domain: 'creditmutuel.fr', color: '#E30613' },
  { id: 'cic', name: 'CIC', domain: 'cic.fr', color: '#003C77' },
  { id: 'lbp', name: 'La Banque Postale', domain: 'labanquepostale.fr', color: '#003DA5' },
  { id: 'bourso', name: 'BoursoBank', domain: 'boursobank.com', color: '#D6006F' },
  { id: 'fortuneo', name: 'Fortuneo', domain: 'fortuneo.fr', color: '#7AB800' },
  { id: 'hello', name: 'Hello bank!', domain: 'hellobank.fr', color: '#00B0E6' },
  { id: 'monabanq', name: 'Monabanq', domain: 'monabanq.com', color: '#5A2A82' },
  { id: 'ccf', name: 'CCF', domain: 'ccf.fr', color: '#00594F' },
  { id: 'revolut', name: 'Revolut', domain: 'revolut.com', color: '#191C1F' },
  { id: 'n26', name: 'N26', domain: 'n26.com', color: '#36A18B' },
  { id: 'qonto', name: 'Qonto', domain: 'qonto.com', color: '#1D1D1B' },
  { id: 'shine', name: 'Shine', domain: 'shine.fr', color: '#1FB4A2' },
  { id: 'sumeria', name: 'Sumeria (Lydia)', domain: 'sumeria.eu', color: '#0A1E5C' },
  { id: 'paypal', name: 'PayPal', domain: 'paypal.com', color: '#003087' },
  { id: 'amex', name: 'American Express', domain: 'americanexpress.com', color: '#016FD0' },
  { id: 'traderep', name: 'Trade Republic', domain: 'traderepublic.com', color: '#1D1D1B' },
];

export const bankOf = (id?: string | null) => BANKS.find(b => b.id === id) ?? null;

/** Logo de la banque : icône du site (chargée par le téléphone), à défaut un rond à l'initiale */
export const bankLogoUrl = (b: Bank) => `https://www.google.com/s2/favicons?domain=${b.domain}&sz=128`;
