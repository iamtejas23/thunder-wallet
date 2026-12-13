// Built-in transaction categories, shared by manual entry (TransactionModal)
// and Smart Expense Capture. Labels are stored on transactions, so never rename
// an existing label.

export const expenseCategories = [
  { icon: 'restaurant', label: 'Food', color: '#F87171' },
  { icon: 'car', label: 'Travel', color: '#4ECDC4' },
  { icon: 'bag-handle', label: 'Shopping', color: '#A78BFA' },
  { icon: 'document-text', label: 'Bills', color: '#FCD34D' },
  { icon: 'home', label: 'Rent', color: '#60A5FA' },
  { icon: 'medkit', label: 'Health', color: '#F87171' },
  { icon: 'game-controller', label: 'Entertainment', color: '#FCD34D' },
  { icon: 'cart', label: 'Groceries', color: '#FB923C' },
  { icon: 'school', label: 'Education', color: '#A78BFA' },
  { icon: 'flame', label: 'Fuel', color: '#F97316' },
  { icon: 'wallet', label: 'Savings', color: '#34D399' },
  { icon: 'ellipsis-horizontal-circle', label: 'Other', color: '#94A3B8' },
];

export const incomeCategories = [
  { icon: 'briefcase', label: 'Salary', color: '#34D399' },
  { icon: 'laptop', label: 'Freelance', color: '#34D399' },
  { icon: 'trending-up', label: 'Investment', color: '#60A5FA' },
  { icon: 'gift', label: 'Gift', color: '#FCD34D' },
  { icon: 'cash', label: 'Bonus', color: '#4ECDC4' },
  { icon: 'ellipsis-horizontal-circle', label: 'Other', color: '#94A3B8' },
];
