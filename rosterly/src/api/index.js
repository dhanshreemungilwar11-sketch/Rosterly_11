import { API_CONFIG } from './config.js';
import { mockRepository } from './mockRepository.js';
import { httpRepository } from './httpRepository.js';

export const repository = API_CONFIG.dataSource === 'api' ? httpRepository : mockRepository;
export { API_CONFIG };
