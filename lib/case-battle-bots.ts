export interface CaseBattleBot {
  id: string;
  name: string;
  title: string;
  avatar: string;
  personality: string;
}

export const BOTS: CaseBattleBot[] = [
  {
    id: 'bot-gaben',
    name: 'Lord Gaben',
    title: 'El Patriarca del Drop',
    avatar: 'crown',
    personality: 'Estos cuchillos toman tiempo, pero la paciencia siempre rinde.',
  },
  {
    id: 'bot-clucky',
    name: 'Clucky',
    title: 'Táctico de Banana',
    avatar: 'target',
    personality: 'Entrada agresiva en Mirage y reflejos calibrados.',
  },
  {
    id: 'bot-neo',
    name: 'Neo-Sniper',
    title: 'El Francotirador Silencioso',
    avatar: 'crosshair',
    personality: 'Un disparo, un objetivo. La matemática del drop es exacta.',
  },
  {
    id: 'bot-jarvis',
    name: 'Jarvis AI',
    title: 'Algoritmo Cuántico',
    avatar: 'cpu',
    personality: 'Cálculo probabilístico optimizado sobre 14 millones de variantes.',
  },
  {
    id: 'bot-boris',
    name: 'Boris Rush-B',
    title: 'Defensa Firme',
    avatar: 'shield',
    personality: 'Control de ángulo y presión constante.',
  },
];
