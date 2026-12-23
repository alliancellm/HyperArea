    /**
     * HyperArea Gelişmiş JavaScript Logger (Toplu Gönderim Özellikli)
     *
     * Logları anında tarayıcı konsoluna yazar, C# tarafındaki dosyaya
     * kaydetmek için ise toplu halde (batch) gönderir.
     *
     * @version 3.0
     */


                    (function (window) {
                        'use strict';

                        // --- YENİ: Toplu gönderim ayarları ---
                        const BATCH_SIZE = 20; // Kaç log birikince Java'a gönderileceğini belirler.
                        let logBuffer = [];    // Logları biriktireceğimiz tampon.

                        const LogLevel = {
                            DEBUG: { name: 'debug', color: '#999', consoleFunc: 'debug' },
                            INFO: { name: 'info', color: '#007bff', consoleFunc: 'info' },
                            WARN: { name: 'warn', color: '#ffc107', consoleFunc: 'warn' },
                            ERROR: { name: 'error', color: '#dc3545', consoleFunc: 'error' }
                        };

                        /**
                         * YENİ: Tampondaki logları C#'a tek seferde gönderen ve tamponu temizleyen fonksiyon.
                         * @private
                         */
                        function _flushBufferToCSharp() {
                            if (logBuffer.length === 0) {
                                return; // Gönderilecek log yoksa çık.
                            }
                        
                                // Tüm logları yeni satır karakteriyle birleştirip tek bir string olarak gönder.
                                const batchString = logBuffer.join('\n');
                            // window.bridge.processCommand("logBatch",batchString,'','');
                                logBuffer = []; // Gönderdikten sonra tamponu temizle.
                            
                        }

                        /**
                         * Tüm loglama işlemlerini yürüten merkezi fonksiyon.
                         * @private
                         */
                        function _log(level, context, ...args) {
                            // --- ADIM 1: ANINDA KONSOLA YAZMA (Bu kısım değişmedi) ---
                            const now = new Date();
                            const timestamp = `[${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}.${now.getMilliseconds().toString().padStart(3, '0')}]`;
                            const contextPrefix = context ? `[${context}]` : '';
                            const levelPrefix = `[${level.name.toUpperCase()}]`;
                            console[level.consoleFunc](`%c${timestamp}${contextPrefix} ${levelPrefix}`, `color: ${level.color}; font-weight: bold;`, ...args);

                            // --- ADIM 2: DOSYAYA YAZILMAK ÜZERE LOGU BİRİKTİRME ---
                            const messageForFile = args.map(arg => {
                                if (arg instanceof Error) {
                                    return `\n--- JS EXCEPTION ---\n${arg.stack || arg.message}`;
                                }
                                if (typeof arg === 'object' && arg !== null) {
                                    try {
                                        return JSON.stringify(arg); // Dosya için daha kompakt format
                                    } catch (e) {
                                        return '[Unserializable Object]';
                                    }
                                }
                                return String(arg);
                            }).join(' ');

                            // Dosya için formatlanmış tam log satırını oluştur.
                            const fileLogEntry = `${timestamp} ${contextPrefix} [${level.name.toUpperCase()}] > ${messageForFile}`;
                            logBuffer.push(fileLogEntry);

                            // --- ADIM 3: TAMPON DOLDUYSA GÖNDER ---
                            if (logBuffer.length >= BATCH_SIZE) {
                                _flushBufferToCSharp();
                            }
                        }

                        const RootLogger = {
                            debug: function (...args) { _log(LogLevel.DEBUG, '', ...args); },
                            info: function (...args) { _log(LogLevel.INFO, '', ...args); },
                            warn: function (...args) { _log(LogLevel.WARN, '', ...args); },
                            error: function (...args) { _log(LogLevel.ERROR, '', ...args); },
                            create: function (context) {
                                return {
                                    debug: function (...args) { _log(LogLevel.DEBUG, context, ...args); },
                                    info: function (...args) { _log(LogLevel.INFO, context, ...args); },
                                    warn: function (...args) { _log(LogLevel.WARN, context, ...args); },
                                    error: function (...args) { _log(LogLevel.ERROR, context, ...args); }
                                };
                            }
                        };
                        
                        // YENİ: Pencere kapatılırken veya sayfadan ayrılırken kalan logları gönder.
                        // Bu, son 19 logun kaybolmasını engeller.
                        window.addEventListener('beforeunload', _flushBufferToCSharp);
                        
                        window.Logger = RootLogger;
                        Logger.info('Toplu gönderim özellikli Gelişmiş JavaScript Logger başarıyla yüklendi.');

                    }(window));
