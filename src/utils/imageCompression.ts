/**
 * Utilitaires pour la compression d'images côté client
 * Permet de réduire la taille des fichiers avant upload pour économiser la bande passante
 */

export interface CompressionOptions {
  maxWidth: number;
  maxHeight: number;
  quality: number; // Entre 0 et 1
  format?: string; // 'image/jpeg', 'image/png', 'image/webp'
}

export interface CompressionResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  compressionRatio: number;
}

/**
 * Compresse une image en redimensionnant et en ajustant la qualité
 */
export const compressImage = (
  file: File,
  options: CompressionOptions
): Promise<CompressionResult> => {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = document.createElement('img');
    
    if (!ctx) {
      reject(new Error('Impossible de créer le contexte canvas'));
      return;
    }
    
    img.onload = () => {
      try {
        // Calculer les nouvelles dimensions en gardant le ratio
        let { width, height } = img;
        
        if (width > height) {
          if (width > options.maxWidth) {
            height = (height * options.maxWidth) / width;
            width = options.maxWidth;
          }
        } else {
          if (height > options.maxHeight) {
            width = (width * options.maxHeight) / height;
            height = options.maxHeight;
          }
        }
        
        canvas.width = width;
        canvas.height = height;
        
        // Dessiner l'image redimensionnée
        ctx.drawImage(img, 0, 0, width, height);
        
        // Convertir en blob puis en fichier
        const outputFormat = options.format || file.type;
        canvas.toBlob((blob) => {
          if (blob) {
            const compressedFile = new File([blob], file.name, {
              type: outputFormat,
              lastModified: Date.now(),
            });
            
            const compressionRatio = ((file.size - compressedFile.size) / file.size * 100);
            
            resolve({
              file: compressedFile,
              originalSize: file.size,
              compressedSize: compressedFile.size,
              compressionRatio
            });
          } else {
            reject(new Error('Échec de la compression'));
          }
        }, outputFormat, options.quality);
        
        // Nettoyer l'URL temporaire
        URL.revokeObjectURL(img.src);
      } catch (error) {
        reject(error);
      }
    };
    
    img.onerror = () => {
      reject(new Error('Impossible de charger l\'image'));
    };
    
    img.src = URL.createObjectURL(file);
  });
};

/**
 * Présets de compression pour différents types d'images
 */
export const COMPRESSION_PRESETS = {
  avatar: {
    maxWidth: 400,
    maxHeight: 400,
    quality: 0.8,
    format: 'image/jpeg'
  },
  cover: {
    maxWidth: 1200,
    maxHeight: 600,
    quality: 0.8,
    format: 'image/jpeg'
  },
  thumbnail: {
    maxWidth: 200,
    maxHeight: 200,
    quality: 0.7,
    format: 'image/jpeg'
  },
  highQuality: {
    maxWidth: 1920,
    maxHeight: 1080,
    quality: 0.9,
    format: 'image/jpeg'
  }
} as const;

/**
 * Valide qu'un fichier est une image supportée
 */
export const validateImageFile = (file: File, maxSizeBytes: number = 10 * 1024 * 1024): string | null => {
  if (!file.type.startsWith('image/')) {
    return 'Le fichier doit être une image';
  }
  
  if (file.size > maxSizeBytes) {
    const maxSizeMB = maxSizeBytes / 1024 / 1024;
    return `Le fichier est trop volumineux (max: ${maxSizeMB}MB)`;
  }
  
  const supportedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!supportedTypes.includes(file.type)) {
    return 'Format d\'image non supporté. Utilisez JPEG, PNG, WebP ou GIF';
  }
  
  return null;
};

/**
 * Formate la taille d'un fichier en unités lisibles
 */
export const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 B';
  
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};
