// API Base URL
const API_URL = 'http://localhost:5000';

// Global Variables
let currentEditId = null;
let expenseChart = null;

// DOM Elements
const expenseForm = document.getElementById('expenseForm');
const expenseName = document.getElementById('expenseName');
const expenseAmount = document.getElementById('expenseAmount');
const expenseCategory = document.getElementById('expenseCategory');
const expenseDate = document.getElementById('expenseDate');
const spendingLimit = document.getElementById('spendingLimit');
const submitBtn = document.getElementById('submitBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const expenseTableBody = document.getElementById('expenseTableBody');
const totalAmount = document.getElementById('totalAmount');
const filterCategory = document.getElementById('filterCategory');
const filterDate = document.getElementById('filterDate');
const filterMonth = document.getElementById('filterMonth');
const applyFilterBtn = document.getElementById('applyFilterBtn');
const clearFilterBtn = document.getElementById('clearFilterBtn');
const clearAllBtn = document.getElementById('clearAllBtn');
const chartCanvas = document.getElementById('expenseChart');
const chartNote = document.getElementById('chartNote');
const logoutBtn = document.getElementById('logoutBtn');
const usernameDisplay = document.getElementById('usernameDisplay');
const limitAlert = document.getElementById('limitAlert');

// Check authentication on page load
async function checkAuth() {
    try {
        const response = await fetch(`${API_URL}/session`, {
            credentials: 'include'
        });
        const data = await response.json();
        
        if (!data.loggedIn) {
            window.location.href = '/login.html';
            return false;
        }
        
        usernameDisplay.textContent = data.username;
        return true;
    } catch (error) {
        console.error('Error checking auth:', error);
        window.location.href = '/login.html';
        return false;
    }
}

// Initialize app on page load
document.addEventListener('DOMContentLoaded', async () => {
    // Check if user is authenticated
    const isAuth = await checkAuth();
    if (!isAuth) return;
    
    // Set today's date as default
    expenseDate.valueAsDate = new Date();
    
    // Load all expenses
    loadExpenses();
    
    // Load chart
    loadChart();
    
    // Load spending limit for today
    loadSpendingLimit();
    
    // Event Listeners
    expenseForm.addEventListener('submit', handleFormSubmit);
    cancelEditBtn.addEventListener('click', cancelEdit);
    applyFilterBtn.addEventListener('click', applyFilters);
    clearFilterBtn.addEventListener('click', clearFilters);
    clearAllBtn.addEventListener('click', clearAllExpenses);
    logoutBtn.addEventListener('click', handleLogout);
    expenseDate.addEventListener('change', loadSpendingLimit);
    spendingLimit.addEventListener('change', saveSpendingLimit);
});

// Handle logout
async function handleLogout() {
    try {
        const response = await fetch(`${API_URL}/logout`, {
            credentials: 'include'
        });
        if (response.ok) {
            window.location.href = '/login.html';
        }
    } catch (error) {
        console.error('Error logging out:', error);
    }
}

// Load spending limit for selected date
async function loadSpendingLimit() {
    try {
        const date = expenseDate.value;
        const response = await fetch(`${API_URL}/getLimit?date=${date}`, {
            credentials: 'include'
        });
        const data = await response.json();
        
        if (data.limit) {
            spendingLimit.value = data.limit;
        } else {
            spendingLimit.value = '';
        }
        
        checkSpendingLimit();
    } catch (error) {
        console.error('Error loading spending limit:', error);
    }
}

// Save spending limit
async function saveSpendingLimit() {
    try {
        const limit = spendingLimit.value;
        const date = expenseDate.value;
        
        if (!limit || !date) return;
        
        const response = await fetch(`${API_URL}/setLimit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ limit, date })
        });
        
        if (response.ok) {
            checkSpendingLimit();
        }
    } catch (error) {
        console.error('Error saving spending limit:', error);
    }
}

// Check if spending exceeds limit
async function checkSpendingLimit() {
    try {
        const date = expenseDate.value;
        const limit = parseFloat(spendingLimit.value);
        
        if (!limit) {
            limitAlert.style.display = 'none';
            return;
        }
        
        // Get expenses for the selected date
        const response = await fetch(`${API_URL}/filter?date=${date}`, {
            credentials: 'include'
        });
        const expenses = await response.json();
        
        const totalSpent = expenses.reduce((sum, exp) => sum + exp.amount, 0);
        
        if (totalSpent > limit) {
            limitAlert.textContent = `⚠️ Warning: You've exceeded your daily limit by ₹${(totalSpent - limit).toFixed(2)}!`;
            limitAlert.style.display = 'block';
        } else {
            limitAlert.style.display = 'none';
        }
    } catch (error) {
        console.error('Error checking spending limit:', error);
    }
}

// Load all expenses from API
async function loadExpenses() {
    try {
        const response = await fetch(`${API_URL}/getExpenses`, {
            credentials: 'include'
        });
        const expenses = await response.json();
        
        renderExpenses(expenses);
        updateTotal();
        checkSpendingLimit();
    } catch (error) {
        console.error('Error loading expenses:', error);
        alert('Failed to load expenses. Make sure the server is running.');
    }
}

// Render expenses in table
function renderExpenses(expenses) {
    expenseTableBody.innerHTML = '';
    
    if (expenses.length === 0) {
        expenseTableBody.innerHTML = `
            <tr class="no-data">
                <td colspan="5">No expenses found.</td>
            </tr>
        `;
        return;
    }
    
    expenses.forEach(expense => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${expense.name}</td>
            <td>₹${parseFloat(expense.amount).toFixed(2)}</td>
            <td><span class="category-badge category-${expense.category}">${expense.category}</span></td>
            <td>${formatDate(expense.date)}</td>
            <td class="action-buttons">
                <button class="btn btn-edit" onclick="editExpense('${expense.id}')">Edit</button>
                <button class="btn btn-delete" onclick="deleteExpense('${expense.id}')">Delete</button>
            </td>
        `;
        expenseTableBody.appendChild(row);
    });
}

// Update total amount
async function updateTotal() {
    try {
        const response = await fetch(`${API_URL}/getTotal`, {
            credentials: 'include'
        });
        const data = await response.json();
        totalAmount.textContent = `₹${data.total}`;
    } catch (error) {
        console.error('Error updating total:', error);
    }
}

// Handle form submission (Add or Edit)
async function handleFormSubmit(e) {
    e.preventDefault();
    
    const expense = {
        name: expenseName.value,
        amount: parseFloat(expenseAmount.value),
        category: expenseCategory.value,
        date: expenseDate.value
    };
    
    try {
        if (currentEditId) {
            // Update existing expense
            const response = await fetch(`${API_URL}/editExpense/${currentEditId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(expense)
            });
            
            if (response.ok) {
                alert('Expense updated successfully!');
                cancelEdit();
            } else {
                alert('Failed to update expense');
            }
        } else {
            // Add new expense
            const response = await fetch(`${API_URL}/addExpense`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(expense)
            });
            
            if (response.ok) {
                alert('Expense added successfully!');
                expenseForm.reset();
                expenseDate.valueAsDate = new Date();
                loadSpendingLimit();
            } else {
                alert('Failed to add expense');
            }
        }
        
        // Reload data
        loadExpenses();
        loadChart();
    } catch (error) {
        console.error('Error saving expense:', error);
        alert('An error occurred. Please try again.');
    }
}

// Edit expense
async function editExpense(id) {
    try {
        const response = await fetch(`${API_URL}/getExpenses`, {
            credentials: 'include'
        });
        const expenses = await response.json();
        const expense = expenses.find(e => e.id === id);
        
        if (expense) {
            currentEditId = id;
            expenseName.value = expense.name;
            expenseAmount.value = expense.amount;
            expenseCategory.value = expense.category;
            expenseDate.value = expense.date;
            
            submitBtn.textContent = 'Update Expense';
            cancelEditBtn.style.display = 'inline-block';
            
            loadSpendingLimit();
            
            // Scroll to form
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    } catch (error) {
        console.error('Error editing expense:', error);
        alert('Failed to load expense details');
    }
}

// Cancel edit mode
function cancelEdit() {
    currentEditId = null;
    expenseForm.reset();
    expenseDate.valueAsDate = new Date();
    submitBtn.textContent = 'Add Expense';
    cancelEditBtn.style.display = 'none';
    loadSpendingLimit();
}

// Delete expense
async function deleteExpense(id) {
    if (!confirm('Are you sure you want to delete this expense?')) {
        return;
    }
    
    try {
        const response = await fetch(`${API_URL}/deleteExpense/${id}`, {
            method: 'DELETE',
            credentials: 'include'
        });
        
        if (response.ok) {
            alert('Expense deleted successfully!');
            loadExpenses();
            loadChart();
        } else {
            alert('Failed to delete expense');
        }
    } catch (error) {
        console.error('Error deleting expense:', error);
        alert('An error occurred. Please try again.');
    }
}

// Apply filters
async function applyFilters() {
    try {
        const params = new URLSearchParams();
        
        if (filterCategory.value !== 'all') {
            params.append('category', filterCategory.value);
        }
        
        if (filterDate.value) {
            params.append('date', filterDate.value);
        }
        
        if (filterMonth.value) {
            params.append('month', filterMonth.value);
        }
        
        const response = await fetch(`${API_URL}/filter?${params.toString()}`, {
            credentials: 'include'
        });
        const expenses = await response.json();
        
        renderExpenses(expenses);
    } catch (error) {
        console.error('Error applying filters:', error);
        alert('Failed to apply filters');
    }
}

// Clear all filters
function clearFilters() {
    filterCategory.value = 'all';
    filterDate.value = '';
    filterMonth.value = '';
    loadExpenses();
}

// Clear all expenses
async function clearAllExpenses() {
    if (!confirm('Are you sure you want to delete ALL expenses? This cannot be undone!')) {
        return;
    }
    
    try {
        const response = await fetch(`${API_URL}/clearAll`, {
            method: 'DELETE',
            credentials: 'include'
        });
        
        if (response.ok) {
            alert('All expenses cleared successfully!');
            loadExpenses();
            loadChart();
        } else {
            alert('Failed to clear expenses');
        }
    } catch (error) {
        console.error('Error clearing expenses:', error);
        alert('An error occurred. Please try again.');
    }
}

// Load and render chart
async function loadChart() {
    try {
        const response = await fetch(`${API_URL}/stats`, {
            credentials: 'include'
        });
        const data = await response.json();
        
        if (data.labels.length === 0) {
            chartNote.style.display = 'block';
            if (expenseChart) {
                expenseChart.destroy();
                expenseChart = null;
            }
            return;
        }
        
        chartNote.style.display = 'none';
        
        // Color palette for categories
        const colors = {
            'Food': '#ffeb3b',
            'Travel': '#64b5f6',
            'Shopping': '#f48fb1',
            'Bills': '#ff8a65',
            'Other': '#b0bec5'
        };
        
        const backgroundColors = data.labels.map(label => colors[label] || '#b0bec5');
        
        const chartData = {
            labels: data.labels,
            datasets: [{
                label: 'Spending by Category',
                data: data.data,
                backgroundColor: backgroundColors,
                borderWidth: 2,
                borderColor: '#fff'
            }]
        };
        
        const config = {
            type: 'pie',
            data: chartData,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            padding: 15,
                            font: {
                                size: 12
                            }
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const label = context.label || '';
                                const value = context.parsed || 0;
                                return `${label}: ₹${value.toFixed(2)}`;
                            }
                        }
                    }
                }
            }
        };
        
        // Destroy existing chart before creating new one
        if (expenseChart) {
            expenseChart.destroy();
        }
        
        expenseChart = new Chart(chartCanvas, config);
    } catch (error) {
        console.error('Error loading chart:', error);
    }
}

// Format date for display
function formatDate(dateString) {
    const date = new Date(dateString + 'T00:00:00');
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return date.toLocaleDateString('en-IN', options);
}