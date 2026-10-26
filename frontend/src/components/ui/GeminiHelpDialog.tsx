import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import './GeminiHelpDialog.css'

const AI_STUDIO_KEYS_URL = 'https://aistudio.google.com/api-keys'

export function GeminiHelpDialog({ onClose }: { onClose: () => void }) {
    const { t } = useTranslation()
    const dialogRef = useRef<HTMLElement>(null)
    const closeRef = useRef<HTMLButtonElement>(null)

    useEffect(() => {
        const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
        closeRef.current?.focus()
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose()
                return
            }
            if (event.key !== 'Tab') return
            const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            )
            if (!focusable?.length) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => {
            window.removeEventListener('keydown', onKeyDown)
            previouslyFocused?.focus()
        }
    }, [onClose])

    return createPortal(
        <div className="gemini-help-backdrop" onMouseDown={event => {
            if (event.target === event.currentTarget) onClose()
        }}>
            <section
                ref={dialogRef}
                className="gemini-help-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="gemini-help-title"
            >
                <button
                    ref={closeRef}
                    type="button"
                    className="gemini-help-close"
                    onClick={onClose}
                    aria-label={t('wizard.stepModelConfig.geminiHelpClose')}
                >×</button>
                <div className="gemini-help-content">
                    <h2 id="gemini-help-title">{t('wizard.stepModelConfig.geminiHelpTitle')}</h2>
                    <ol>
                        <li>
                            {t('wizard.stepModelConfig.geminiHelpStep1')}{' '}
                            <a href={AI_STUDIO_KEYS_URL} target="_blank" rel="noreferrer">
                                {t('wizard.stepModelConfig.geminiHelpOpenAiStudio')}
                            </a>
                        </li>
                        <li>{t('wizard.stepModelConfig.geminiHelpStep2')}</li>
                        <li>{t('wizard.stepModelConfig.geminiHelpStep3')}</li>
                        <li>{t('wizard.stepModelConfig.geminiHelpStep4')}</li>
                    </ol>
                    <p>{t('wizard.stepModelConfig.geminiHelpExistingKey')}</p>
                    <p className="gemini-help-workspace">{t('wizard.stepModelConfig.geminiHelpWorkspace')}</p>
                </div>
            </section>
        </div>, document.body,
    )
}
