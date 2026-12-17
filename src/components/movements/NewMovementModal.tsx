import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Users, UserCheck, ArrowRightLeft, CreditCard, Percent, AlertCircle, TrendingUp, TrendingDown, RotateCcw } from 'lucide-react';
import { Group, MovementType, SplitMode, UserProfile, Movement, SimplifiedDebt } from '../../core/types';
import { eurosToCents, centsToEuros, splitEqually, formatCurrency, formatPercentage } from '../../core/money';
import { splitByPercentages } from '../../core/split';
import { validateSettlement } from '../../core/settlement';
import { repository } from '../../data/index';
import { CustomSelect } from '../common/CustomSelect';

interface NewMovementModalProps {
  groups: Group[];
  currentUser: UserProfile;
  initialGroupId?: string;
  initialType?: MovementType;
  initialPaidById?: string;
  initialRecipientId?: string;
  initialAmountCents?: number;
  initialConcept?: string;
  movementToEdit?: Movement;
  onClose: () => void;
  onCreated: (movement: Movement) => void;
}

export const NewMovementModal: React.FC<NewMovementModalProps> = ({
  groups,
  currentUser,
  initialGroupId,
  initialType,
  initialPaidById,
  initialRecipientId,
  initialAmountCents,
  initialConcept,
  movementToEdit,
  onClose,
  onCreated,
}) => {
  const isEditing = Boolean(movementToEdit);

  const [selectedGroupId, setSelectedGroupId] = useState(
    movementToEdit?.groupId || initialGroupId || ''
  );
  const [type, setType] = useState<MovementType>(
    movementToEdit?.type || initialType || 'SHARED_EXPENSE'
  );
  const [concept, setConcept] = useState(
    movementToEdit?.concept || initialConcept || ''
  );
  const [amountInput, setAmountInput] = useState(
    movementToEdit
      ? centsToEuros(movementToEdit.amountCents).toString().replace('.', ',')
      : initialAmountCents
      ? centsToEuros(initialAmountCents).toString().replace('.', ',')
      : ''
  );
  const [date, setDate] = useState(
    movementToEdit
      ? movementToEdit.date.slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );
  const [paidById, setPaidById] = useState(
    movementToEdit?.paidById || initialPaidById || currentUser.id
  );
  const [recipientId, setRecipientId] = useState(
    movementToEdit?.recipientId || initialRecipientId || ''
  );
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [groupDebts, setGroupDebts] = useState<SimplifiedDebt[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    repository.getUsers().then(setAllUsers);
  }, []);

  useEffect(() => {
    if (selectedGroupId) {
      repository.getGroupDebts(selectedGroupId).then(setGroupDebts);
    }
  }, [selectedGroupId]);

  const currentGroup = groups.find((g) => g.id === selectedGroupId) || groups[0];
  // El modo de reparto se define a nivel de grupo (Configuración del grupo)
  const splitMode: SplitMode = currentGroup?.defaultSplitMode ?? 'EQUAL';

  useEffect(() => {
    if (currentGroup && !isEditing) {

      if (!initialRecipientId) {
        const otherMember = currentGroup.members.find((m) => m.userId !== paidById);
        if (otherMember) {
          setRecipientId(otherMember.userId);
        }
      }
    }
  }, [selectedGroupId, currentGroup, isEditing, initialType, initialRecipientId, paidById]);

  const groupMembers = currentGroup
    ? currentGroup.members.map((m) => {
        const u = allUsers.find((user) => user.id === m.userId);
        return {
          ...m,
          name: u ? u.name : 'Usuario',
        };
      })
    : [];

  // Calcular la suma actual de porcentajes cuando se está en modo porcentaje
  const totalPercentageSum = groupMembers.reduce((acc, m) => acc + (m.percentage || 0), 0);
  const isPercentageValid = Math.abs(totalPercentageSum - 100) < 0.05;
  const isSingleMemberGroup = groupMembers.length === 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const amountCents = eurosToCents(amountInput);
    if (!amountCents || amountCents <= 0) {
      setFormError('Introduce un importe válido superior a 0.');
      return;
    }
    if (!concept.trim()) {
      setFormError('Introduce un concepto para el movimiento.');
      return;
    }

    if ((type === 'SHARED_EXPENSE' || type === 'REFUND') && splitMode === 'PERCENTAGE' && !isPercentageValid) {
      setFormError(`Los porcentajes del grupo suman ${formatPercentage(totalPercentageSum)}. Corrígelos en Configuración del grupo para poder repartir.`);
      return;
    }

    setIsSubmitting(true);

    let shares: { userId: string; amountCents: number; percentage?: number }[] = [];

    if (type === 'SHARED_EXPENSE' || type === 'REFUND') {
      const memberCount = groupMembers.length;
      if (splitMode === 'EQUAL') {
        const splits = splitEqually(amountCents, memberCount);
        shares = groupMembers.map((m, idx) => ({
          userId: m.userId,
          amountCents: splits[idx],
        }));
      } else {
        // Porcentual determinista con Resto Mayor (Hare-Niemeyer)
        const pctConfigs = groupMembers.map((m) => ({
          userId: m.userId,
          percentage: m.percentage,
        }));
        shares = splitByPercentages(amountCents, pctConfigs);
      }
    } else if (type === 'INDIVIDUAL_EXPENSE' || type === 'LOAN') {
      shares = [{ userId: recipientId, amountCents }];
    } else if (type === 'INCOME') {
      shares = [{ userId: paidById, amountCents }];
    }

    try {
      let savedMov: Movement;
      if (isEditing && movementToEdit) {
        savedMov = await repository.updateMovement(movementToEdit.id, {
          groupId: selectedGroupId,
          type,
          concept: concept.trim(),
          amountCents,
          paidById,
          recipientId: (type === 'INDIVIDUAL_EXPENSE' || type === 'LOAN' || type === 'SETTLEMENT') ? recipientId : undefined,
          splitMode: (type === 'SHARED_EXPENSE' || type === 'REFUND') ? splitMode : undefined,
          date: new Date(date).toISOString(),
          shares,
        });
      } else {
        savedMov = await repository.createMovement({
          groupId: selectedGroupId,
          type,
          concept: concept.trim(),
          amountCents,
          paidById,
          recipientId: (type === 'INDIVIDUAL_EXPENSE' || type === 'LOAN' || type === 'SETTLEMENT') ? recipientId : undefined,
          splitMode: (type === 'SHARED_EXPENSE' || type === 'REFUND') ? splitMode : undefined,
          date: new Date(date).toISOString(),
          shares,
        });
      }

      onCreated(savedMov);
    } catch (err) {
      console.error(err);
      setFormError(err instanceof Error ? err.message : 'Error al guardar el movimiento.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalContent = (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 overflow-hidden">
      <div className="bg-white dark:bg-slate-900 h-full w-full sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-3xl flex flex-col shadow-2xl border-0 sm:border sm:border-slate-100 dark:sm:border-slate-800 overflow-hidden animate-in fade-in duration-150">
        {/* Header */}
        <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {isEditing ? 'Editar Movimiento' : 'Registrar Movimiento'}
            </h2>
            {type === 'SETTLEMENT' && (
              <p className="text-xs text-slate-400">Liquidación de saldos y devoluciones</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 dark:text-slate-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tipo de movimiento selector */}
        {isSingleMemberGroup ? (
          <div className="p-3 bg-indigo-50/50 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/50 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setType('SHARED_EXPENSE');
                setFormError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                type !== 'INCOME'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <TrendingDown className="w-4 h-4" />
              <span>Gasto personal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setType('INCOME');
                setFormError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition-all ${
                type === 'INCOME'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <TrendingUp className="w-4 h-4" />
              <span>Ingreso</span>
            </button>
          </div>
        ) : (
          <div className="p-4 bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setType('SHARED_EXPENSE');
                setFormError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl text-xs font-medium transition-all ${
                type === 'SHARED_EXPENSE'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Compartido</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setType('INDIVIDUAL_EXPENSE');
                setFormError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl text-xs font-medium transition-all ${
                type === 'INDIVIDUAL_EXPENSE'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Adelanto</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setType('LOAN');
                setFormError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl text-xs font-medium transition-all ${
                type === 'LOAN'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>Préstamo</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setType('SETTLEMENT');
                setFormError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl text-xs font-medium transition-all ${
                type === 'SETTLEMENT'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>Liquidación</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setType('REFUND');
                setFormError(null);
              }}
              className={`flex flex-col items-center gap-1 py-2 px-1 rounded-xl text-xs font-medium transition-all ${
                type === 'REFUND'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reembolso</span>
            </button>
          </div>
        )}

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 overscroll-contain">
          {/* Grupo */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Grupo</label>
            <CustomSelect
              value={selectedGroupId}
              onChange={(val) => {
                setSelectedGroupId(val);
                if (formError) setFormError(null);
              }}
              options={groups.map((g) => ({
                value: g.id,
                label: `${g.icon} ${g.name}`,
              }))}
              placeholder="Selecciona un grupo..."
              buttonClassName="w-full py-2.5 px-3.5 text-sm font-medium"
            />
          </div>

          {/* Importe grande */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Importe (€)</label>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                placeholder="0,00"
                required
                value={amountInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '' || /^\d*([.,]\d{0,2})?$/.test(raw)) {
                    setAmountInput(raw);
                    if (formError) setFormError(null);
                  }
                }}
                className="w-full text-2xl font-bold px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl focus:ring-2 focus:ring-brand-500 focus:outline-none pr-10"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xl font-bold text-slate-400">
                €
              </span>
            </div>
          </div>

          {/* Concepto */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Concepto</label>
            <input
              type="text"
              placeholder={
                type === 'INCOME'
                  ? 'Ej: Nómina, transferencia, venta...'
                  : isSingleMemberGroup
                  ? 'Ej: Compra supermercado, farmacia, transporte...'
                  : type === 'SHARED_EXPENSE'
                  ? 'Ej: Cena en restaurante, compra semanal'
                  : type === 'INDIVIDUAL_EXPENSE'
                  ? 'Ej: Billete de tren de Luis'
                  : type === 'LOAN'
                  ? 'Ej: Préstamo para fianza'
                  : type === 'REFUND'
                  ? 'Ej: Devolución de prenda, reembolso de reserva...'
                  : 'Ej: Devolución Bizum'
              }
              required
              value={concept}
              onChange={(e) => {
                setConcept(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-brand-500 focus:outline-none"
            />
          </div>

          {/* Pagador y Receptor (solo grupos compartidos) */}
          {!isSingleMemberGroup && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {type === 'LOAN'
                  ? 'Quién presta'
                  : type === 'SETTLEMENT'
                  ? 'Quién devuelve dinero'
                  : type === 'REFUND'
                  ? 'Quién recibe el reembolso'
                  : 'Quién ha pagado'}
              </label>
              <CustomSelect
                value={paidById}
                onChange={(val) => setPaidById(val)}
                options={groupMembers.map((m) => ({
                  value: m.userId,
                  label: `${m.name} ${m.userId === currentUser.id ? '(Tú)' : ''}`,
                }))}
                buttonClassName="w-full py-2 px-3 text-sm"
              />
            </div>

            {type !== 'SHARED_EXPENSE' && type !== 'REFUND' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {type === 'LOAN'
                    ? 'Quién recibe'
                    : type === 'INDIVIDUAL_EXPENSE'
                    ? 'Quién debe el 100%'
                    : 'Quién recibe la devolución'}
                </label>
                <CustomSelect
                  value={recipientId}
                  onChange={(val) => setRecipientId(val)}
                  options={groupMembers
                    .filter((m) => m.userId !== paidById)
                    .map((m) => ({
                      value: m.userId,
                      label: `${m.name} ${m.userId === currentUser.id ? '(Tú)' : ''}`,
                    }))}
                  buttonClassName="w-full py-2 px-3 text-sm"
                />
              </div>
            )}
          </div>

          )}

          {/* Reparto definido a nivel de grupo (solo lectura para grupos compartidos) */}
          {(type === 'SHARED_EXPENSE' || type === 'REFUND') && !isSingleMemberGroup && (
            <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
              <p className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                <Percent className="w-3.5 h-3.5" />
                {type === 'REFUND'
                  ? splitMode === 'EQUAL'
                    ? 'Reducción a partes iguales (configuración del grupo)'
                    : 'Reducción porcentual (configuración del grupo)'
                  : splitMode === 'EQUAL'
                  ? 'Reparto a partes iguales (configuración del grupo)'
                  : 'Reparto porcentual (configuración del grupo)'}
              </p>

              {splitMode === 'EQUAL' ? (
                <p className="text-slate-500">
                  {groupMembers.map((m) => m.name).join(', ')} ({groupMembers.length} personas)
                </p>
              ) : (
                <div className="space-y-1">
                  {groupMembers.map((m) => (
                    <div key={m.userId} className="flex items-center justify-between text-slate-600">
                      <span className="truncate">{m.name}</span>
                      <span className="font-medium">{formatPercentage(m.percentage)}</span>
                    </div>
                  ))}
                </div>
              )}

              {splitMode === 'PERCENTAGE' && !isPercentageValid && (
                <p className="text-[11px] text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Los porcentajes del grupo suman {formatPercentage(totalPercentageSum)}. Corrígelos en la configuración del grupo.
                </p>
              )}
            </div>
          )}
          {/* Aviso inteligente de liquidación / deuda inversa */}
          {type === 'SETTLEMENT' && amountInput && (
            (() => {
              const validation = validateSettlement(
                paidById,
                recipientId,
                eurosToCents(amountInput),
                groupDebts
              );
              if (validation.warningMessage) {
                return (
                  <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl text-xs text-amber-900 space-y-2">
                    <p className="flex items-start gap-1.5 font-medium">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>{validation.warningMessage}</span>
                    </p>
                    {validation.currentDebtCents > 0 && (
                      <button
                        type="button"
                        onClick={() => setAmountInput(centsToEuros(validation.currentDebtCents).toString().replace('.', ','))}
                        className="text-[11px] font-bold text-amber-800 underline hover:text-amber-900"
                      >
                        Ajustar importe a la deuda exacta ({formatCurrency(validation.currentDebtCents)})
                      </button>
                    )}
                  </div>
                );
              }
              return null;
            })()
          )}

          {/* Fecha */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Fecha</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white dark:[color-scheme:dark] rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-brand-500 focus:outline-none"
            />
          </div>

          {/* Botones de acción */}
          <div className="pt-3 pb-1 sticky bottom-0 bg-white dark:bg-slate-900 space-y-2.5">
            {formError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !selectedGroupId || ((type === 'SHARED_EXPENSE' || type === 'REFUND') && splitMode === 'PERCENTAGE' && !isPercentageValid)}
                className="flex-1 py-2.5 px-4 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-sm font-semibold shadow-md shadow-brand-500/20 active:scale-[0.98] transition-all disabled:opacity-50"
              >
                {isSubmitting ? 'Guardando...' : type === 'INCOME' ? 'Registrar Ingreso' : type === 'REFUND' && !isEditing ? 'Registrar Reembolso' : isEditing ? 'Guardar Cambios' : 'Registrar Gasto'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
};
