// Panel languages. Portuguese is the source text; anything without a translation stays as written.
const T = {
  en: {
    Mundo: 'World', Pista: 'Road', Moto: 'Bike',
    Clima: 'Weather', Estação: 'Season', Hora: 'Time', Temperatura: 'Temp.', Trânsito: 'Traffic', Polícia: 'Police', Painel: 'Dash', Tema: 'Theme', Gráficos: 'Graphics', Modo: 'Mode', Idioma: 'Language',
    Limpo: 'Clear', Nublado: 'Cloudy', Chuva: 'Rain', Tempestade: 'Storm', Neblina: 'Fog', Neve: 'Snow', Primavera: 'Spring', Verão: 'Summer', Outono: 'Autumn', Inverno: 'Winter',
    Amanhecer: 'Sunrise', Dia: 'Day', Entardecer: 'Sunset', Noite: 'Night', Nenhum: 'None', Leve: 'Light', Pesado: 'Heavy', Desligada: 'Off', Perseguição: 'Chase',
    Baixa: 'Low', Média: 'Medium', Alta: 'High', Clássico: 'Classic', Pérola: 'Pearl', Esportivo: 'Sport', Urbano: 'Urban',
    'Toque para ligar': 'Tap to start', 'Toque para recomeçar': 'Tap to restart', 'Toque no painel: opções': 'Tap the dash: options', 'Toque 2x = câmera lenta': 'Double tap = slow motion',
    'Fim da jornada': 'Journey over', Queda: 'Crash', 'Última vida': 'Last life', 'Novo recorde': 'New record', 'Checkpoint disponível': 'Checkpoint available', 'Checkpoint indisponível na demo': 'No checkpoint in the demo',
    Recorde: 'Best', Última: 'Last', 'Um game de': 'A game by', 'Modo urbano': 'Urban mode', 'Modo esportivo': 'Sport mode',
    Brasil: 'Brazil', EUA: 'USA', Noruega: 'Norway', Suíça: 'Switzerland', França: 'France', Egito: 'Egypt', Japão: 'Japan',
    'Deserto do Atacama': 'Atacama Desert', Fiordes: 'Fjords', Alpes: 'Alps', Gizé: 'Giza', Himalaia: 'Himalayas', 'Monte Fuji e Tóquio': 'Mount Fuji & Tokyo', 'Volta para casa': 'Back home',
  },
  es: {
    Mundo: 'Mundo', Pista: 'Ruta', Moto: 'Moto',
    Clima: 'Clima', Estação: 'Estación', Hora: 'Hora', Temperatura: 'Temperatura', Trânsito: 'Tráfico', Polícia: 'Policía', Painel: 'Tablero', Tema: 'Tema', Gráficos: 'Gráficos', Modo: 'Modo', Idioma: 'Idioma',
    Limpo: 'Despejado', Nublado: 'Nublado', Chuva: 'Lluvia', Tempestade: 'Tormenta', Neblina: 'Niebla', Neve: 'Nieve', Primavera: 'Primavera', Verão: 'Verano', Outono: 'Otoño', Inverno: 'Invierno',
    Amanhecer: 'Amanecer', Dia: 'Día', Entardecer: 'Atardecer', Noite: 'Noche', Nenhum: 'Ninguno', Leve: 'Ligero', Pesado: 'Denso', Desligada: 'Apagada', Perseguição: 'Persecución',
    Baixa: 'Baja', Média: 'Media', Alta: 'Alta', Clássico: 'Clásico', Pérola: 'Perla', Esportivo: 'Deportivo', Urbano: 'Urbano',
    'Toque para ligar': 'Toca para encender', 'Toque para recomeçar': 'Toca para reiniciar', 'Toque no painel: opções': 'Toca el tablero: opciones', 'Toque 2x = câmera lenta': 'Toca 2x = cámara lenta',
    'Fim da jornada': 'Fin del viaje', Queda: 'Caída', 'Última vida': 'Última vida', 'Novo recorde': 'Nuevo récord', 'Checkpoint disponível': 'Checkpoint disponible', 'Checkpoint indisponível na demo': 'Sin checkpoint en la demo',
    Recorde: 'Récord', Última: 'Última', 'Um game de': 'Un juego de', 'Modo urbano': 'Modo urbano', 'Modo esportivo': 'Modo deportivo',
    Brasil: 'Brasil', EUA: 'EE. UU.', Noruega: 'Noruega', Suíça: 'Suiza', França: 'Francia', Egito: 'Egipto', Japão: 'Japón',
    'Deserto do Atacama': 'Desierto de Atacama', Fiordes: 'Fiordos', Alpes: 'Alpes', Gizé: 'Guiza', Himalaia: 'Himalaya', 'Monte Fuji e Tóquio': 'Monte Fuji y Tokio', 'Volta para casa': 'Regreso a casa',
  },
};
export const tr = (lang, s) => T[lang]?.[s] ?? s;
